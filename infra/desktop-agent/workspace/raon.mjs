import { failure } from './local-link.mjs';
import { sensitive } from './privacy.mjs';
import { validPath } from './files.mjs';

export class Raon {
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
      content: { requestId, text, reason, model: 'raon-1-mini' },
    });
    this.active = null;
    this.emit({ type: 'chat.done', requestId, reason });
  }
  prompt(id, text, previous = []) {
    if (this.seen.has(id))
      return this.emit({ type: 'chat.sync', ...this.sync() });
    if (this.active) throw failure('BUSY');
    if (!this.fixed) throw failure('MODEL');
    if (sensitive(text)) throw failure('SENSITIVE');
    this.seen.add(id);
    const history = [...previous, ...this.history]
      .filter((line) => ['user', 'agent'].includes(line.role))
      .slice(-8)
      .map((line) => ({
        role: line.role === 'user' ? 'user' : 'assistant',
        content: line.text.slice(0, 1800),
      }));
    const turn = { id };
    this.active = turn;
    this.history.push({ requestId: id, role: 'user', text });
    this.emit({ type: 'chat.accepted', requestId: id, text });
    this.record({
      type: 'chat.send',
      source: 'runner',
      actor: 'USER',
      link: 'prompt/' + id,
      content: { requestId: id, text, model: 'raon-1-mini' },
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
      const text = await this.workspace.read(path).catch(() => null);
      if (text === null || text.length > budget || sensitive(text)) continue;
      budget -= text.length;
      files.push({ name: path, text, editable: true });
      turn.files.set(path, text);
    }
    if (this.active === turn)
      this.request({ id: turn.id, input: { question, history, files } });
  }
  async receive({ id, result }) {
    const turn = this.active;
    if (!turn || turn.id !== id || turn.writing) return;
    if (!result) return this.cancelTimeout(turn);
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
          sensitive(text) ||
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
        await this.workspace.edit(name, text);
        written.push(name);
        this.record({
          type: 'file.write',
          actor: 'AI',
          source: 'runner',
          parent: 'prompt/' + id,
          content: { path: name, requestId: id },
        });
        this.emit({ type: 'file.changed', path: name });
      }
      this.finish(
        turn,
        result.reply +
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
