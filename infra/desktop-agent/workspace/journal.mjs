import { randomUUID } from 'node:crypto';
import {
  mkdir,
  readFile,
  readdir,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises';
import { filterEvidence } from './evidence.mjs';

const uuid = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;
const block = 3 * 1024 * 1024;
const isChange = (e) => e.source === 'file' && e.content.diff !== undefined;
async function persist(path, value) {
  const temp = path + '.' + randomUUID();
  await writeFile(temp, JSON.stringify(value), { mode: 0o600 });
  await rename(temp, path);
}

export class Journal {
  constructor(transport, directory = '/var/lib/sphinx/events') {
    this.spool = directory;
    this.provider = 'raon';
    this.enhanced = false;
    this.identifiers = new Map();
    this.transport = transport;
    this.sequence = 0;
    this.batchNumber = 0;
    this.links = new Map();
    this.buffer = [];
    this.chain = Promise.resolve();
  }
  async open({ sequence, batchNumber, evidenceEnabled, cliEvidenceProviders, provider, generation }) {
    this.cliEvidenceProviders = Array.isArray(cliEvidenceProviders) ? cliEvidenceProviders : [];
    this.enhanced = evidenceEnabled === true;
    this.generation = generation ?? 0;
    if(provider) this.provider = provider;
    await mkdir(this.spool, { recursive: true, mode: 0o700 });
    this.sequence = sequence;
    this.batchNumber = batchNumber;
    const saved = await readFile(this.spool + '/cursor', 'utf8').then(
      JSON.parse,
      () => null,
    );
    let sealed = saved?.sequence ?? 0;
    this.sequence = Math.max(this.sequence, sealed);
    this.batchNumber = Math.max(this.batchNumber, saved?.batchNumber ?? 0);
    const names = await readdir(this.spool);
    for (const name of names.filter((name) => /^\d+\.json$/.test(name))) {
      const batch = JSON.parse(await readFile(this.spool + '/' + name, 'utf8'));
      sealed = Math.max(sealed, batch.events.at(-1).sequence);
      this.sequence = Math.max(this.sequence, sealed);
      this.batchNumber = Math.max(this.batchNumber, batch.batchNumber);
    }
    const buffered = await readFile(this.spool + '/pending', 'utf8').then(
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
  // 공급사 ID와 Hook의 상관 키는 메모리에서만 사용한다.
  pseudonym(key) {
    if(!this.identifiers.has(key)) this.identifiers.set(key,randomUUID());
    return this.identifiers.get(key);
  }
  record(input) {
    const { actor, source, link, parent }=input;
    const content={...input.content};
    if(typeof content.requestId === 'string' && !uuid.test(content.requestId))
      content.requestId=this.pseudonym('request/'+content.requestId);
    const details = this.enhanced && this.cliEvidenceProviders?.includes(this.provider)===true;
    const safe=filterEvidence({...input,content},this.provider,this.enhanced,details);
    if(!safe) return Promise.resolve();
    const {type}=safe;
    const previous = this.lastChange;
    const parentSequence=this.links.get(parent) ??
      (parent && input.fileChangeId && previous?.id === input.fileChangeId && previous.parent === parent
        ? previous.sequence : null);
    if (source === 'file') this.lastChange = {id:input.fileChangeId,parent,sequence:parentSequence};
    const context={};
    if(this.enhanced){
      context.schemaVersion=2;
      context.generation=this.generation;
      context.observation=safe.observation;
      context.omittedReason=safe.omittedReason;
      if(parent && parentSequence===null && !safe.omittedReason){
        context.omittedReason='unlinked';
        context.observation='unobserved';
      }
      for(const key of ['turnId','agentId','parentAgentId','toolCallId','fileChangeId','saveId','runId'])
        if(uuid.test(input[key])) context[key]=input[key];
      if(uuid.test(safe.content.requestId) && (type.startsWith('chat.')||source==='runner'||source==='acp'))
        context.turnId=safe.content.requestId;
      if(source==='hook' && details)context.provider=this.provider;
      if(source==='hook' && type.startsWith('tool.') && (link || parent)) context.toolCallId=this.pseudonym(link ?? parent);
    }
    const event={
      sequence:++this.sequence,
      timestamp:input.timestamp ?? new Date().toISOString(),
      type,source,actor,content:safe.content,parentSequence,...context,
    };
    if(link && !this.links.has(link)) this.links.set(link,event.sequence);
    this.buffer.push(event);
    if(parent && ['tool.result','terminal.exit','chat.answer','agent.stop','model.response','agent.end','file.modify','file.create','file.delete'].includes(type))
      this.links.delete(parent);
    return this.enqueue(()=>persist(this.spool+'/pending',this.buffer));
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
            (bytes + length > block || events.length >= 1000 ||
              // 대화나 도구 기록 한 건에 오류가 나도 파일 차이는 별도로 수신할 수 있게 한다.
              isChange(events[0]) !== isChange(e))
          )
            break;
          bytes += length;
          events.push(e);
        }
        const batchNumber = this.batchNumber + 1;
        await persist(this.spool + '/' + batchNumber + '.json', {
          attemptId: process.env.ATTEMPT_ID,
          batchNumber,
          events,
        });
        this.batchNumber = batchNumber;
        this.buffer.splice(0, events.length);
        await persist(this.spool + '/cursor', {
          sequence: events.at(-1).sequence,
          batchNumber,
        });
        await persist(this.spool + '/pending', this.buffer);
      }
    });
  }
  async retryMissing(ranges) {
    if (this.sending || !ranges.length) return;
    const names = (await readdir(this.spool)).filter((name) =>
      /^\d+\.json$/.test(name),
    );
    for (const name of names) {
      const batch = JSON.parse(await readFile(this.spool + '/' + name, 'utf8'));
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
    const files = (await readdir(this.spool))
      .filter((n) => /^\d+\.json$/.test(n))
      .sort((a, b) => parseInt(a, 10) - parseInt(b, 10));
    // 장애가 난 한 묶음 때문에 뒤의 파일 변경까지 막지 않는다.
    // 미확인 파일은 같은 번호와 같은 내용으로 다음 전송 때 재시도한다.
    let failed;
    let complete = true;
    let next = 0;
    const send = async () => {
      while (next < files.length) {
        const path = this.spool + '/' + files[next++];
        try {
          const batch = JSON.parse(await readFile(path, 'utf8'));
          const ack = await this.transport('event-batches', batch);
          const first = batch.events[0].sequence;
          const last = batch.events.at(-1).sequence;
          if (ack?.batchNumber !== batch.batchNumber ||
              !Number.isInteger(ack.acceptedThrough) ||
              !Array.isArray(ack.missing) ||
              ack.missing.some(([lo, hi]) => lo <= last && hi >= first) ||
              (ack.acceptedThrough < last && !ack.missing.some(([, hi]) => hi < first))) {
            complete = false;
            continue;
          }
          await rm(path);
        } catch (error) {
          failed ??= error;
        }
      }
    };
    await Promise.all([send(), send()]);
    if (failed) throw failed;
    return complete && this.buffer.length === 0;
  }
}
