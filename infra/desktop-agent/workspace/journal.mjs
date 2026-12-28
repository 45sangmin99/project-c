import { randomUUID } from 'node:crypto';
import {
  mkdir,
  readFile,
  readdir,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises';
import { clean } from './privacy.mjs';

const spool = '/var/lib/sphinx/events';
const block = 3 * 1024 * 1024;
async function persist(path, value) {
  const temp = spool + '/.' + randomUUID();
  await writeFile(temp, JSON.stringify(value), { mode: 0o600 });
  await rename(temp, path);
}

export class Journal {
  constructor(transport) {
    this.transport = transport;
    this.sequence = 0;
    this.batchNumber = 0;
    this.links = new Map();
    this.buffer = [];
    this.chain = Promise.resolve();
  }
  async open({ sequence, batchNumber }) {
    await mkdir(spool, { recursive: true, mode: 0o700 });
    this.sequence = sequence;
    this.batchNumber = batchNumber;
    const saved = await readFile(spool + '/cursor', 'utf8').then(
      JSON.parse,
      () => null,
    );
    let sealed = saved?.sequence ?? 0;
    this.sequence = Math.max(this.sequence, sealed);
    this.batchNumber = Math.max(this.batchNumber, saved?.batchNumber ?? 0);
    const names = await readdir(spool);
    for (const name of names.filter((name) => /^\d+\.json$/.test(name))) {
      const batch = JSON.parse(await readFile(spool + '/' + name, 'utf8'));
      sealed = Math.max(sealed, batch.events.at(-1).sequence);
      this.sequence = Math.max(this.sequence, sealed);
      this.batchNumber = Math.max(this.batchNumber, batch.batchNumber);
    }
    const buffered = await readFile(spool + '/pending', 'utf8').then(
      JSON.parse,
      () => [],
    );
    // heartbeat의 최댓값은 수신 확인이 아니다. 디스크에서 묶음으로 확정한 번호만 건너뛴다.
    this.buffer = buffered.filter((event) => event.sequence > sealed);
    this.sequence = Math.max(this.sequence, this.buffer.at(-1)?.sequence ?? 0);
  }
  enqueue(fn) {
    const work = this.chain.then(fn);
    this.chain = work.catch(() => undefined);
    return work;
  }
  record({
    type,
    actor,
    source,
    content,
    timestamp = new Date().toISOString(),
    link,
    parent,
  }) {
    const safe = clean(content);
    const serialized = JSON.stringify(safe);
    const parts = [];
    if (Buffer.byteLength(serialized) > block) {
      // 묶음의 크기만 제한한다. 긴 출력은 자르지 않고 순서대로 나누어 저장한다.
      for (let i = 0; i < serialized.length; i += 256 * 1024) {
        parts.push({
          chunk: serialized.slice(i, i + 256 * 1024),
          offset: i,
          length: serialized.length,
        });
      }
    } else parts.push(safe);
    const parentSequence = this.links.get(parent) ?? null;
    for (const part of parts) {
      const event = {
        sequence: ++this.sequence,
        timestamp,
        type,
        source,
        actor,
        content: part,
        parentSequence,
      };
      if (link && !this.links.has(link)) this.links.set(link, event.sequence);
      this.buffer.push(event);
    }
    if (
      parent &&
      ['tool.result', 'terminal.exit', 'chat.answer'].includes(type)
    )
      this.links.delete(parent);
    return this.enqueue(() => persist(spool + '/pending', this.buffer));
  }
  async seal() {
    await this.enqueue(async () => {
      while (this.buffer.length) {
        let bytes = 0;
        const events = [];
        for (const e of this.buffer) {
          const length = Buffer.byteLength(JSON.stringify(e));
          if (
            events.length &&
            (bytes + length > block || events.length >= 1000)
          )
            break;
          bytes += length;
          events.push(e);
        }
        const batchNumber = this.batchNumber + 1;
        await persist(spool + '/' + batchNumber + '.json', {
          attemptId: process.env.ATTEMPT_ID,
          batchNumber,
          events,
        });
        this.batchNumber = batchNumber;
        this.buffer.splice(0, events.length);
        await persist(spool + '/cursor', {
          sequence: events.at(-1).sequence,
          batchNumber,
        });
        await persist(spool + '/pending', this.buffer);
      }
    });
  }
  async retryMissing(ranges) {
    if (this.sending || !ranges.length) return;
    const names = (await readdir(spool)).filter((name) =>
      /^\d+\.json$/.test(name),
    );
    for (const name of names) {
      const batch = JSON.parse(await readFile(spool + '/' + name, 'utf8'));
      if (
        ranges.some(
          ([lo, hi]) =>
            lo <= batch.events.at(-1).sequence &&
            hi >= batch.events[0].sequence,
        )
      ) {
        await this.flush();
        return;
      }
    }
  }
  async flush() {
    if (this.sending) return this.sending;
    this.sending = this.transmit().finally(() => {
      this.sending = null;
    });
    return this.sending;
  }
  async transmit() {
    await this.seal();
    const files = (await readdir(spool))
      .filter((n) => /^\d+\.json$/.test(n))
      .sort((a, b) => parseInt(a, 10) - parseInt(b, 10));
    for (const name of files) {
      const path = spool + '/' + name;
      const batch = JSON.parse(await readFile(path, 'utf8'));
      const ack = await this.transport('event-batches', batch);
      if (
        ack.batchNumber !== batch.batchNumber ||
        !Array.isArray(ack.missing) ||
        !Number.isInteger(ack.acceptedThrough)
      )
        return false;
      if (
        ack.missing.some(
          ([lo, hi]) =>
            lo <= batch.events.at(-1).sequence &&
            hi >= batch.events[0].sequence,
        )
      )
        return false;
      await rm(path);
    }
    return this.buffer.length === 0;
  }
}
