import { createHash, randomUUID } from 'node:crypto';
import { failure } from './local-link.mjs';
import { hasMask, redactText, sensitive } from './privacy.mjs';
import { validPath } from './files.mjs';

export class Raon {
  agentId=randomUUID();
  models = ['raon-1-mini'];
  history = [];
  seen = new Set();
  active = null;
  constructor(emit, record, request, workspace) {
    Object.assign(this, { emit, record, request, workspace });
  }
  sync() {
    return {
      models: this.models,
      model: this.fixed,
      active: this.active?.id ?? null,
      partial: '',
      messages: this.history.slice(-100),
      permissions: [],
      progress: [],
      interrupted: false,
    };
  }
  select(model) {
    if (!this.models.includes(model)||(this.fixed&&this.fixed!==model)) throw failure('MODEL');
    this.fixed = model;
  }
  cancel(id) {
    if (this.active?.id === id && !this.active.writing)
      this.finish(this.active, '', 'cancelled');
  }
  finish(turn, text, reason = 'end_turn') {
    if (this.active !== turn) return;
    clearTimeout(turn.timer);
    const requestId = turn.id;
    if (text) {
      this.history.push({ requestId, role: 'agent', text });
      this.emit({ type: 'chat.delta', requestId, text });
    }
    this.record({
      type: 'chat.answer',
      source: 'runner',
      actor: 'AI',
      parent: 'prompt/' + requestId,
      agentId:this.agentId,
      content: { requestId, text, reason, model: 'raon-1-mini', durationMs:Date.now()-turn.started, usage:turn.usage },
    });
    this.retry=reason==='interrupted'?requestId:null;
    this.active = null;
    this.emit({ type: 'chat.done', requestId, reason });
  }
  prompt(id, input, previous = [],retryOf) {
    if (this.seen.has(id))
      return this.emit({ type: 'chat.sync', ...this.sync() });
    if (this.active) throw failure('BUSY');
    if (!this.fixed) throw failure('MODEL');
    const text = redactText(input);
    if (!text?.trim()) throw failure('SENSITIVE');
    const retried=this.retry===retryOf && this.history.some(e=>e.role==='user' && e.requestId===retryOf && e.text===text);
    this.retry=null;
    this.seen.add(id);
    const history = [...previous, ...this.history]
      .filter((line) => ['user', 'agent'].includes(line.role) && typeof line.text==='string')
      .slice(-8)
      .flatMap((line) => {
        const content=redactText(line.text);
        return content ? [{
          role: line.role === 'user' ? 'user' : 'assistant',
          content: content.slice(0, 1800),
        }] : [];
      });
    const turn = { id, started:Date.now() };
    this.active = turn;
    this.history.push({ requestId: id, role: 'user', text });
    this.emit({ type: 'chat.accepted', requestId: id, text });
    this.record({
      type: 'chat.send',
      source: 'runner',
      actor: 'USER',
      link: 'prompt/' + id,
      agentId:this.agentId,
      content: { requestId: id, text, model: 'raon-1-mini',...(retried?{retryOf}:{}) },
    });
    turn.timer = setTimeout(() => this.cancelTimeout(turn), 70000);
    void this.prepare(turn, text, history).catch(() =>
      this.cancelTimeout(turn),
    );
  }
  cancelTimeout(turn) {
    if (!turn.writing)
      this.finish(
        turn,
        '라온 응답을 받지 못했습니다. 다시 시도해 주세요.',
        'interrupted',
      );
  }
  async prepare(turn, question, history) {
    const entries = await this.workspace.list();
    turn.names = new Set(entries.map((f) => f.path));
    const files = [];
    turn.files = new Map();
    let budget = 34000;
    entries.sort(
      (a, b) =>
        Number(question.includes(b.path)) - Number(question.includes(a.path)),
    );
    for (const { path, size } of entries) {
      if (this.active !== turn) return;
      if (files.length >= 80) break;
      if (size > budget * 3 || path.length > 240 || !validPath(path)) continue;
      const original = await this.workspace.read(path).catch(() => null);
      if (original === null || original.length > budget) continue;
      const text = redactText(original);
      if (text === null || text.length > budget) continue;
      // 가린 복사본으로 원본을 덮어쓸 수 없도록 쓰기 허용 목록에서도 제외한다.
      const editable = original === text && !hasMask(text);
      budget -= text.length;
      files.push({ name: path, text, editable });
      if (editable) turn.files.set(path, text);
    }
    if (this.active === turn)
      this.request({ id: turn.id, input: { question, history, files } });
  }
  async receive({ id, result }) {
    const turn = this.active;
    if (!turn || turn.id !== id || turn.writing) return;
    const reply = typeof result?.reply==='string' ? redactText(result.reply) : null;
    if (!reply) return this.cancelTimeout(turn);
    turn.usage=result.usage;
    turn.writing = true;
    clearTimeout(turn.timer);
    const written = [];
    try {
      const entries = await this.workspace.list();
      const names = new Set(entries.map((f) => f.path));
      const edits = new Set();
      for (const { name, text } of result.edits) {
        if (
          !validPath(name) ||
          sensitive(text) || hasMask(text) || hasMask(name) ||
          edits.has(name) ||
          (turn.names.has(name)
            ? !turn.files.has(name) ||
              turn.files.get(name) !== (await this.workspace.read(name))
            : names.has(name))
        )
          throw failure('CONFLICT');
        edits.add(name);
      }
      for (const { name, text } of result.edits) {
        if (!this.workspace.running()) throw failure('STATE');
        const toolCallId=randomUUID();
        const link='edit/'+toolCallId;
        const context={source:'runner',actor:'AI',toolCallId,agentId:this.agentId};
        const tool={tool:'write_file',requestId:id};
        this.record({...context,type:'tool.call',link,parent:'prompt/'+id,content:tool});
        let hashes;
        try {
          const expected=turn.files.has(name)?createHash('sha256').update(turn.files.get(name)).digest('hex'):null;
          hashes=await this.workspace.edit(name,text,expected);
        } catch(error) {
          this.record({...context,type:'tool.result',parent:link,content:{...tool,outcome:'error'}});
          throw error;
        }
        written.push(name);
        const parent='write/'+toolCallId;
        this.record({...context,type:'file.write',parent:link,link:parent,content:{path:name,requestId:id,...hashes}});
        this.workspace.direct?.({path:name,...hashes,actor:'AI',toolCallId,parent,turnId:id,agentId:this.agentId});
        this.record({...context,type:'tool.result',parent:link,content:{...tool,outcome:'success'}});
        this.emit({ type: 'file.changed', path: name });
      }
      this.finish(
        turn,
        reply +
          (written.length ? '\n\n변경한 파일 · ' + written.join(', ') : ''),
      );
    } catch {
      this.finish(
        turn,
        '파일이 변경됐거나 저장할 수 없습니다.' +
          (written.length ? ' 저장된 파일 · ' + written.join(', ') : ''),
        'interrupted',
      );
    }
  }
}
