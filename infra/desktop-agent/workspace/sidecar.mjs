import { access } from 'node:fs/promises';
import { constants } from 'node:fs';
import { getCACertificates, setDefaultCACertificates } from 'node:tls';
import { identify } from './task-identity.mjs';
import { collectorSocket, listen, failure } from './local-link.mjs';
import { root } from './files.mjs';
import { Journal } from './journal.mjs';
import { Snapshots } from './snapshots.mjs';
import { serveModel } from './model-proxy.mjs';

const task = await identify();
const base = new URL(
  '/internal/v1/attempts/' + task.attemptId + '/',
  process.env.INTERNAL_API_ORIGIN,
);
let token,
  ready = false,
  working = false,
  restored = false,
  files,
  backup = 'unchanged',
  delivering = false;
if (base.protocol !== 'https:') throw new Error('Private API requires TLS');
// 사설 수집기의 공개 인증서를 추가하되 S3의 표준 인증서 검증도 유지한다.
if (process.env.INTERNAL_API_CA)
  setDefaultCACertificates([
    ...getCACertificates('default'),
    process.env.INTERNAL_API_CA,
  ]);
async function transport(endpoint, data) {
  const response = await fetch(new URL(endpoint, base), {
    method: data ? 'POST' : 'GET',
    redirect: 'error',
    headers: {
      authorization: 'Bearer ' + token,
      'x-task-id': task.taskId,
      'content-type': 'application/json',
    },
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(
      ['checkpoint', 'ide'].includes(endpoint) ? 60000 : 10000,
    ),
  });
  if (!response.ok) throw failure('COLLECTOR');
  return response.json();
}
const journal = new Journal(transport);
let modelServer;
// Pi 응시에서만 연다. 답을 한 글자씩 넘겨야 하므로 transport와 달리 전체 시간을 재지 않는다.
function openModel() {
  if (journal.provider !== 'pi' || modelServer) return;
  modelServer = serveModel({
    isOpen: () => ready && working && !drained,
    onUnlinked: (content) =>
      void journal.record({ type: 'model.unlinked', source: 'gateway', actor: 'UNKNOWN', content }),
    send: (endpoint, { body, headers, signal }) =>
      fetch(new URL(endpoint, base), {
        method: 'POST', redirect: 'error', body, signal,
        headers: {
          ...headers,
          authorization: 'Bearer ' + token,
          'x-task-id': task.taskId,
          'content-type': 'application/json',
        },
      }),
  });
}
async function beat() {
  if (!ready || delivering) return;
  delivering = true;
  const current = backup;
  try {
    const receipt = await transport('heartbeat', {
      backup: current,
      sequence: journal.sequence,
      batchNumber: journal.batchNumber,
    });
    if (receipt.missing?.length)
      void journal.retryMissing(receipt.missing).catch(() => undefined);
    if (backup === current && current === 'ok') backup = 'unchanged';
  } catch(error){
    if(working) publish({storageUnavailable:true});
    throw error;
  } finally {
    delivering = false;
  }
}
async function save(final) {
  try {
    const result = await files.run(() => files.save(final));
    backup = 'ok';
    return result;
  } catch (error) {
    backup = 'failed';
    throw error;
  } finally {
    void beat().catch(() => undefined);
  }
}
let initialization;
async function init(data) {
  token = process.env.COLLECTOR_TOKEN;
  if (!/^[\w-]{43}$/.test(token)) throw failure('AUTH');
  await access(root, constants.R_OK | constants.W_OK);
  await journal.open(data);
  files = new Snapshots(transport, journal, data.limit, (packet) =>
    publish({ browser: packet }),
  );
  await files.open();
  if (data.working) {
    working = true;
    restored = true;
  }
  ready = true;
  openModel();
  try { await beat(); } catch (error) { ready=false; throw error; }
}
let drained = false;
const publish = await listen(collectorSocket, async ({ method, data }) => {
  if (method === 'init') {
    initialization ??= init(data).catch((e) => {
      initialization = null;
      throw e;
    });
    await initialization;
    return { ready };
  }
  if (!ready) throw failure('UNAVAILABLE');
  switch (method) {
    case 'ide':
      if (!working || drained) throw failure('STATE');
      return transport('ide', data);
    case 'health':
      return { ready, working };
    case 'continue':
      working = true;
      restored = true;
      drained = false;
      break;
    case 'restore':
      if (!restored) {
        await files.run(() => files.restore());
        restored = true;
      }
      break;
    case 'begin':
      journal.provider=data?.provider ?? journal.provider;
      openModel();
      if (!restored) {
        await files.run(() => files.restore());
        restored = true;
      }
      // 시작 직후 복구 가능한 최초 사본을 확보한다.
      if (!working) {
        await save(true);
        working = true;
        drained = false;
      }
      break;
    case 'event':
      if(working && !drained) await journal.record(data);
      break;
    case 'direct':
      if(data.tool==='start') {
        files.running.set(data.toolCallId,data);
        break;
      }
      if(data.tool==='end' && files.running.has(data.toolCallId))
        files.running.get(data.toolCallId).endedAt=data.endedAt;
      if(working && !drained) await files.run(async()=>{
        if(data.tool==='end') {
          await files.scan({immediate:true}).finally(()=>files.running.delete(data.toolCallId));
          if (journal.buffer.some(e => e.source === 'file'))
            void journal.flush().catch(() => undefined);
          return;
        }
        if(!data.scanOnly) files.direct.set(data.path,data);
        try {
          await files.scan({immediate:true});
        } finally {
          files.direct.delete(data.path);
        }
        if (journal.buffer.some(e => e.source === 'file'))
          void journal.flush().catch(() => undefined);
      });
      break;
    case 'drain':
      if (!drained) {
        await files.run(() => files.scan({ final: true }));
        await journal.record({source:'gateway',actor:'UNKNOWN',type:'session.end',content:{}});
        working = false;
        drained = true;
      }
      break;
    case 'save':
      return save(true);
    case 'flush': {
      // 진행 중이던 전송이 실패해도 제출 시점의 마지막 변경까지 다시 전송한다.
      if(journal.sending) await journal.sending.catch(() => undefined);
      const complete = await journal.flush();
      await beat().catch(() => undefined);
      return { complete: complete && journal.buffer.length === 0 };
    }
    case 'end':
      working = false;
      break;
    default:
      throw failure('UNKNOWN');
  }
});

function every(ms, fn) {
  let busy = false;
  setInterval(async () => {
    if (!ready || busy) return;
    busy = true;
    try {
      await fn();
    } catch {
      /* 미확인 사본은 다음 회차에도 보존한다. */
    } finally {
      busy = false;
    }
  }, ms);
}
every(10000, beat);
every(5000, () => journal.flush());
every(2000, () => working && files.run(() => files.scan()));
every(30000, () => working && save(false));
