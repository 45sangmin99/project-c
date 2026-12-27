import { createHmac, timingSafeEqual } from 'node:crypto';
import { request as localRequest } from 'node:http';
import { request as remoteRequest } from 'node:https';
import { WebSocket } from 'ws';
import { MAX_BUFFER } from './protocol.mjs';

export const FILE_LIMIT = 1536 * 1024;
export const WIRE_LIMIT = 2 * MAX_BUFFER + 4096;

export function check(valid) {
  if (!valid) throw new Error('Rejected relay request');
}

export function signAgent(key, owner, nonce) {
  return createHmac('sha256', key)
    .update('sphinx:agent:v1:' + owner + ':' + nonce)
    .digest('base64url');
}

export function matches(actual, expected) {
  return (
    typeof actual === 'string' &&
    /^[\w-]{43}$/.test(actual) &&
    timingSafeEqual(Buffer.from(actual), Buffer.from(expected))
  );
}

export function send(socket, message, limit = WIRE_LIMIT) {
  if (socket.readyState !== WebSocket.OPEN) return false;
  try {
    const text =
      typeof message === 'string' ? message : JSON.stringify(message);
    if (socket.bufferedAmount + Buffer.byteLength(text) <= limit) {
      socket.send(text, (error) => {
        if (error && socket.readyState === WebSocket.OPEN) socket.terminate();
      });
      return true;
    }
  } catch {
    // A close during a write is terminal. Never queue or replay input.
  }
  socket.terminate();
  return false;
}

export function closeCode(code) {
  return [1000, 1008, 1011, 1013].includes(code) ? code : 1011;
}

export class BodyTooLarge extends Error {}

export async function readBody(stream) {
  const chunks = [];
  let size = 0;
  // Leave inbound HTTP sockets writable long enough to return 413.
  for await (const chunk of stream.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > FILE_LIMIT) throw new BodyTooLarge();
    chunks.push(chunk);
  }
  check(stream.complete);
  return Buffer.concat(chunks, size);
}

// Only the fixed /files operation, never a caller-supplied URL or headers.
export async function postFiles({
  socketPath,
  peer,
  tls,
  site,
  ticket,
  body,
  signal,
}) {
  check(body.length <= FILE_LIMIT);
  const deadline = AbortSignal.timeout(8000);
  const options = {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Content-Length': body.length,
      Origin: site,
      Authorization: 'Bearer ' + ticket,
    },
    agent: false,
    signal: signal ? AbortSignal.any([deadline, signal]) : deadline,
  };
  const response = await new Promise((resolve, reject) => {
    const req = socketPath
      ? localRequest({ ...options, socketPath, path: '/files' }, resolve)
      : remoteRequest(
          peer + '/files',
          { ...tls, ...options, rejectUnauthorized: true },
          resolve,
        );
    req.once('error', reject);
    req.end(body);
  });
  try {
    const data = await readBody(response);
    return { status: response.statusCode, body: data };
  } finally {
    response.destroy();
  }
}
