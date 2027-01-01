import { createHash, randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import {
  mkdir,
  open,
  readFile,
  readdir,
  rename,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { failure } from './local-link.mjs';
import {
  isInternal,
  inventory,
  maxFile,
  maxFiles,
  maxSize,
  readStable,
  replace,
  signature,
  validPath,
  warnings,
} from './files.mjs';
import { StringDecoder } from 'node:string_decoder';
import { sensitive } from './privacy.mjs';

const stable = '/var/lib/sphinx/stable';
const object = (sha) => stable + '/' + sha;
const digest = () => createHash('sha256');
// 저장 알림은 보통 0.3초 안에 온다. 이보다 최근에 바뀐 파일은 주체를 아직 모를 수 있다.
const settleTime = 1500;
const maxWaits = 2;

async function snapshot(item) {
  return readStable(item.path, async (file, info) => {
    if (signature(info) !== item.stamp) throw failure('CHANGED');
    // 임시 파일을 만들기 전에 전 구간을 검사한다. 두 번째 읽기도 검사한 블록과 대조한다.
    const hash=digest();
    const chunks=[];
    const decoder=new StringDecoder('utf8');
    let tail='',binary=false,total=0;
    for await (const chunk of file.createReadStream({autoClose:false,start:0})) {
      total+=chunk.length;
      if(total>maxFile) throw failure('OVERSIZE');
      hash.update(chunk);
      const text=tail+decoder.write(chunk);
      if(sensitive(text)) return null;
      binary ||= chunk.includes(0);
      tail=text.slice(-2048);
      chunks.push(digest().update(chunk).digest('hex'));
    }
    if(sensitive(tail+decoder.end())) return null;
    if(total!==info.size || signature(await file.stat())!==item.stamp) throw failure('CHANGED');
    const tmp = stable + '/.' + randomUUID();
    const dest = await open(tmp, 'wx', 0o600);
    try {
      let index=0;
      for await (const chunk of file.createReadStream({autoClose:false,start:0})) {
        if(digest().update(chunk).digest('hex')!==chunks[index++]) throw failure('CHANGED');
        await dest.writeFile(chunk);
      }
      if(index!==chunks.length) throw failure('CHANGED');
      await dest.close();
      const sha256 = hash.digest('hex');
      await rename(tmp, object(sha256));
      return { ...item, sha256, binary };
    } finally {
      await dest.close();
      await rm(tmp, { force: true });
    }
  });
}
async function diff(before, after) {
  if (before?.binary || after?.binary) return {};
  const a = before ? await readFile(object(before.sha256), 'utf8') : '';
  const b = after ? await readFile(object(after.sha256), 'utf8') : '';
  let start = 0,
    end = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  while (
    start + end < a.length &&
    start + end < b.length &&
    a[a.length - end - 1] === b[b.length - end - 1]
  )
    end++;
  return {
    diff: {
      start,
      removed: a.slice(start, a.length - end),
      added: b.slice(start, b.length - end),
    },
  };
}

export class Snapshots {
  constructor(transport, journal, limit, notify) {
    this.transport = transport;
    this.journal = journal;
    this.limit = limit;
    this.notify = notify;
    this.index = new Map();
    this.uploaded = new Set();
    this.direct = new Map();
    // 지금 실행 중인 AI 도구다. 하나뿐이고 그 시간 안에 바뀐 파일만 잇는다. 주체는 단정하지 않는다.
    this.running = new Map();
    this.exclusions = new Map();
    // 알림을 기다리며 기록을 미룬 횟수다. 계속 바뀌는 파일도 정한 횟수 뒤에는 기록한다.
    this.waits = new Map();
    this.chain = Promise.resolve();
  }
  run(work) {
    const job = this.chain.then(work);
    this.chain = job.catch(() => undefined);
    return job;
  }
  async open() {
    await mkdir(stable, { recursive: true, mode: 0o700 });
    const entries = await readFile(stable + '/index', 'utf8').then(
      JSON.parse,
      () => [],
    );
    this.index = new Map(entries.map((item) => [item.path, item]));
  }
  /**
   * 주기 검사가 저장 알림보다 먼저 파일을 보면 '주체 미상'으로 남는다. 방금 바뀐 파일은 다음 검사로 미룬다.
   * 지운 파일에는 변경 시각이 없으므로 한 번만 미룬다.
   */
  shouldWait(path, current, immediate, now = Date.now()) {
    if (this.direct.has(path)) return false;
    // 도구가 끝난 직후의 검사는 그 도구가 바꾼 파일을 지금 이어야 한다.
    if (immediate && this.runningTool(current)) return false;
    const waited = this.waits.get(path) ?? 0;
    const changedAt = Number(current?.stamp.split('/')[3] ?? now);
    if (waited >= (current ? maxWaits : 1) || now - changedAt > settleTime) return false;
    this.waits.set(path, waited + 1);
    return true;
  }
  runningTool(current) {
    if (this.running.size !== 1) return undefined;
    const [tool] = this.running.values();
    // 검사는 늦게 돌 수 있으므로 파일에 남은 변경 시각(ctime)을 본다. 지운 파일에는 시각이 없다.
    const changedAt = Number(current?.stamp?.split('/')[3] ?? NaN);
    const slack = 20; // 파일 시각은 시계보다 조금 늦게 간다.
    if (changedAt < tool.startedAt - slack || changedAt > (tool.endedAt ?? Infinity) + slack) return undefined;
    return tool;
  }
  async record(path, old, current) {
    // 저장소 묶음은 저장할 때마다 바뀐다. 응시자의 행동이 아니므로 기록하지 않는다.
    if (isInternal(path)) return;
    const confirmed = this.direct.get(path);
    const beforeSha256=old?.sha256 ?? null;
    const afterSha256=current?.sha256 ?? null;
    const matched = confirmed && confirmed.beforeSha256===beforeSha256 && confirmed.afterSha256===afterSha256;
    const actor = matched ? confirmed.actor : 'UNKNOWN';
    const during = this.runningTool(current);
    const context = {
      fileChangeId: randomUUID(),
      ...(matched ? { parent:confirmed.parent, saveId:confirmed.saveId,toolCallId:confirmed.toolCallId,
                       turnId:confirmed.turnId,agentId:confirmed.agentId }
        : during ? { toolCallId:during.toolCallId,turnId:during.turnId,agentId:during.agentId } : {}),
    };
    this.direct.delete(path);
    this.waits.delete(path);
    const type = !current
      ? 'file.delete'
      : !old
        ? 'file.create'
        : 'file.modify';
    const info = {
      path,
      size: current?.size ?? 0,
      previousSize: old?.size ?? 0,
      beforeSha256,afterSha256,
      binary: !!(old?.binary || current?.binary),
    };
    if (!info.binary && Math.max(info.size, info.previousSize) > 192 * 1024) {
      // 대형 텍스트는 메모리에 한 번에 올리지 않고 바뀐 바이트 구간을 기록한다.
      const left = old ? await open(object(old.sha256), 'r') : null;
      const right = current ? await open(object(current.sha256), 'r') : null;
      try {
        const size = 192 * 1024;
        for (
          let offset = 0;
          offset < Math.max(info.size, info.previousSize);
          offset += size
        ) {
          const read = async (handle) => {
            if (!handle) return Buffer.alloc(0);
            const { buffer, bytesRead } = await handle.read(
              Buffer.alloc(size),
              0,
              size,
              offset,
            );
            return buffer.subarray(0, bytesRead);
          };
          const a = await read(left),
            b = await read(right);
          if (!a.equals(b))
            await this.journal.record({
        ...context,
              type,
              actor,
              source: 'file',
              content: {
                ...info,
                diff: { offset, removed: a.toString(), added: b.toString() },
              },
            });
        }
      } finally {
        await left?.close();
        await right?.close();
      }
    } else {
      await this.journal.record({
        ...context,
        type,
        actor,
        source: 'file',
        content: { ...info, ...(await diff(old, current)) },
      });
    }
  }

  async scan({ final = false, initial = false, immediate = false } = {}) {
    const first = await inventory();
    if(!immediate) await delay(final ? 80 : 250);
    const {items,bytes}=immediate?first:await inventory();
    const stamps = new Map(first.items.map((item) => [item.path, item.stamp]));
    const fresh = new Map();
    const warn = warnings(items, bytes, this.limit);
    const overflow =
      bytes > maxSize ||
      items.length > maxFiles ||
      items.some((f) => f.size > maxFile);
    this.notify({ type: 'storage', bytes, warnings: warn });
    if (overflow) throw failure('OVERSIZE');
    let changed = false;
    for (const item of items) {
      const old = this.index.get(item.path);
      let next = old;
      if (old?.stamp !== item.stamp) {
        if (!final && !initial && this.shouldWait(item.path, item, immediate)) {
          if (old) fresh.set(item.path, old);
          continue;
        }
        this.waits.delete(item.path);
        if (stamps.get(item.path) !== item.stamp) {
          if (final) throw failure('CHANGED');
        } else {
          try {
            next = await snapshot(item);
          } catch (err) {
            if (final || !['CHANGED', 'ENOENT', 'ELOOP'].includes(err.code))
              throw err;
          }
        }
      }
      if(next===null) {
        if(!initial && this.exclusions.get(item.path)!==item.stamp)
          await this.journal.record({type:'file.excluded',actor:'UNKNOWN',source:'file',content:{}});
        this.exclusions.set(item.path,item.stamp);
        changed ||= !!old;
        continue;
      }
      if (next) {
        this.exclusions.delete(item.path);
        fresh.set(item.path,next);
      }
      if (next?.sha256 !== old?.sha256) {
        changed = true;
        if (!initial) await this.record(item.path, old, next);
      }
    }
    const paths = new Set(items.map((i) => i.path));
    for (const [path, old] of this.index) {
      if (paths.has(path)) continue;
      if (!final && !initial && this.shouldWait(path, null, immediate)) {
        fresh.set(path, old);
        continue;
      }
      if (!initial) await this.record(path, old, null);
      changed = true;
    }
    for(const path of this.exclusions.keys()) if(!paths.has(path)) this.exclusions.delete(path);
    this.index = fresh;
    if (changed || initial) {
      await writeFile(stable + '/next', JSON.stringify([...fresh.values()]), {
        mode: 0o600,
      });
      await rename(stable + '/next', stable + '/index');
      const keep = new Set([...fresh.values()].map((f) => f.sha256));
      for (const item of await readdir(stable)) {
        if (/^[a-f0-9]{64}$/.test(item) && !keep.has(item)) {
          this.uploaded.delete(item);
          await rm(object(item), { force: true });
        }
      }
      this.notify({ type: 'file.changed' });
    }
  }

  async save(final) {
    await this.scan({ final });
    const files = [...this.index.values()].map(({ path, size, sha256 }) => ({
      path,
      size,
      sha256,
    }));
    const missing = [...new Set(files.map((f) => f.sha256))].filter(
      (sha) => !this.uploaded.has(sha),
    );
    for (let i = 0; i < missing.length; i += 32) {
      const hashes = missing.slice(i, i + 32);
      const urls = await this.transport('upload-urls', { hashes });
      for (let j = 0; j < hashes.length; j += 4) {
        await Promise.all(
          hashes.slice(j, j + 4).map(async (sha) => {
            const { size } = await stat(object(sha));
            const result = await fetch(urls[sha], {
              method: 'PUT',
              headers: {
                'Content-Length': String(size),
                'x-amz-checksum-sha256': Buffer.from(sha, 'hex').toString('base64'),
              },
              body: createReadStream(object(sha)),
              duplex: 'half',
              redirect: 'error',
              signal: AbortSignal.timeout(60000),
            });
            if (!result.ok) throw failure('S3');
            this.uploaded.add(sha);
          }),
        );
      }
    }
    try {
      return await this.transport('checkpoint', { files });
    } catch (e) {
      this.uploaded.clear();
      throw e;
    }
  }

  async restore() {
    const { files } = await this.transport('restore');
    if (
      !Array.isArray(files) ||
      files.length > maxFiles ||
      files.reduce((n, f) => n + f.size, 0) > maxSize
    )
      throw failure('OVERSIZE');
    for (let i = 0; i < files.length; i += 32) {
      const batch = files.slice(i, i + 32);
      const urls = await this.transport('download-urls', {
        hashes: batch.map((f) => f.sha256),
      });
      for (const f of batch) {
        if (!validPath(f.path) || f.size > maxFile) throw failure('PATH');
        const response = await fetch(urls[f.sha256], {
          redirect: 'error',
          signal: AbortSignal.timeout(60000),
        });
        if (!response.ok || !response.body) throw failure('S3');
        await replace(f.path, async (handle) => {
          const hash = digest();
          let size = 0;
          for await (const data of response.body) {
            size += data.length;
            if (size > f.size) throw failure('INTEGRITY');
            hash.update(data);
            await handle.writeFile(data);
          }
          if (size !== f.size || hash.digest('hex') !== f.sha256)
            throw failure('INTEGRITY');
        });
      }
    }
    await this.scan({ final: true, initial: true });
  }
}
