// 응시자가 나란히 쓰는 AI 대화들이다. 대화마다 Pi 프로세스를 하나씩 두고 서로의 대화를 섞지 않는다.
import { failure } from './local-link.mjs';
import { Pi } from './pi.mjs';

/** 만들 수 있는 대화 수 */
export const maxSessions = 12;
// Pi 하나가 약 120MB를 쓴다. 쉬는 대화는 껐다가 다시 쓸 때 저장된 대화로 이어 연다.
const maxLive = 3;
const uuid = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;

export class PiSessions {
  items = new Map();

  constructor(emit, record, workspace, options) {
    Object.assign(this, { emit, write: record, workspace, options });
    this.main = this.make('main');
  }

  make(id, extra = {}) {
    // 첫 대화의 소식은 예전 웹도 읽도록 그대로 보내고, 나머지는 감싸서 섞이지 않게 한다.
    const emit = id === 'main' ? this.emit
      : (event) => this.emit(event.type === 'file.changed' ? event : { type: 'session.event', session: id, event });
    const tree = extra.tree ?? 'main';
    // 기록 수집기는 제출하는 폴더만 본다. 다른 워크트리의 파일 변경을 같은 이름의 파일에 잇지 않는다.
    const workspace = {
      direct: (notice) => pi.tree === 'main' && this.workspace.direct(notice),
      restore: (path, before, after) => this.workspace.restore(path, before, after, pi.tree),
    };
    const record = (event) => {
      if (event.type === 'chat.answer') this.completedAt = Date.now();
      this.write(event);
    };
    const pi = new Pi(emit, record, workspace, {
      directory: this.options.pathOf?.(tree) ?? this.options.directory,
      ...this.options, ...(id === 'main' ? {} : { id }), ...extra,
    });
    pi.previous = [];
    pi.title = null;
    pi.createdAt = Date.now();
    pi.fixed = this.main?.fixed;
    this.items.set(id, pi);
    return pi;
  }

  find(id = 'main') {
    const pi = this.items.get(id);
    if (!pi) throw failure('SESSION');
    return pi;
  }

  get models() { return this.main.models; }
  get history() { return this.main.history; }
  get seen() { return this.main.seen; }
  get fixed() { return this.main.fixed; }
  /** 일하는 대화가 하나라도 있으면 그 요청. 제출할 때 묻고 멈추는 데 쓴다. */
  get active() { return [...this.items.values()].find((pi) => pi.active)?.active ?? null; }

  /** 승인 대기나 응답이 끊긴 요청 때문에 무한히 작업 중으로 보이지 않게 한다. */
  activity() {
    let latest = 0;
    for (const pi of this.items.values()) {
      const turn = pi.active;
      if (turn && !turn.cancelled && !pi.decisions.size) {
        latest = Math.max(latest, turn.progressAt ?? turn.started);
      }
    }
    return {
      aiBusy: latest > Date.now() - 2 * 60_000,
      aiProgressAt: latest || undefined,
      aiCompletedAt: this.completedAt,
    };
  }

  select(model) {
    this.main.select(model);
  }

  info(id, pi) {
    return { id, title: pi.title, createdAt: pi.createdAt, removed: pi.removed === true };
  }
  sync() {
    return {
      ...this.main.sync(),
      sessions: [...this.items].map(([id, pi]) => ({
        ...this.info(id, pi), history: id === 'main' ? [] : pi.previous, ...pi.sync(),
      })),
    };
  }
  showList() {
    this.emit({ type: 'session.list', sessions: [...this.items].map(([id, pi]) => this.info(id, pi)) });
  }

  /** 새 컨테이너에서 저장해 둔 대화를 되살린다. main의 대화는 Runner가 맡는다. */
  restore(sessions) {
    for (const { id, title, lines } of sessions ?? []) {
      if (!uuid.test(id) || this.items.has(id) || this.items.size >= maxSessions) continue;
      const pi = this.make(id);
      pi.title = title ?? null;
      pi.previous = lines;
      for (const { requestId } of lines) if (requestId) pi.seen.add(requestId);
    }
  }

  /** 켜 둘 자리를 만든다. 모두 일하는 중이면 기다리게 한다. */
  makeRoom(pi) {
    if (pi.child) return;
    const live = [...this.items.values()].filter((item) => item.child && item !== pi);
    if (live.length < maxLive) return;
    const idle = live.filter((item) => !item.active && !item.waiting.size).sort((a, b) => a.touched - b.touched);
    if (!idle.length) throw failure('SESSION_LIMIT');
    idle[0].close();
  }

  open() {
    this.main.open();
  }

  prompt(requestId, text, previous, retryOf, { session, ...options } = {}) {
    const pi = this.find(session);
    pi.branchName = this.options.branchOf?.(pi.tree) ?? null;
    if (pi === this.main) pi.previous = previous;
    this.makeRoom(pi);
    return pi.prompt(requestId, text, pi.previous, retryOf, options);
  }
  cancel(requestId) {
    [...this.items.values()].find((pi) => pi.active?.id === requestId)?.cancel(requestId);
  }
  cancelAll() {
    for (const pi of this.items.values()) if (pi.active) pi.cancel(pi.active.id);
  }
  decide(callId, allow, always) {
    [...this.items.values()].find((pi) => pi.decisions.has(callId))?.decide(callId, allow, always);
  }
  queued({ session, requestId, action }) {
    const pi = this.find(session);
    if (action === 'now') this.makeRoom(pi);
    pi.takeQueued(requestId, action);
  }
  detail({ session, callId }) {
    return this.find(session).details.get(callId) ?? null;
  }

  note(type, id, content) {
    this.write({
      type, source: 'web', actor: 'USER', ...(id === 'main' ? {} : { agentId: id }),
      content: { ...(id === 'main' ? {} : { sessionId: id }), ...content },
    });
  }

  async create({ id, title, from, tree }) {
    if (this.items.has(id)) return this.showList();
    if (this.items.size >= maxSessions) throw failure('SESSION_LIMIT');
    const source = from && this.find(from.session);
    const copy = source?.copyUntil(from.requestId);
    const pi = this.make(id, {
      tree: tree ?? copy?.tree ?? 'main', approval: source?.approval ?? this.main.approval, thinking: source?.thinking ?? this.main.thinking,
      ...(copy?.isStarted ? { fork: copy.session } : {}),
    });
    pi.title = title ?? null;
    pi.levels = this.main.levels;
    if (copy) {
      try {
        pi.previous = source.previous;
        // 원래 대화가 더 이어지기 전에 바로 베낀다.
        this.makeRoom(pi);
        pi.history = source.history.map((line) => ({ ...line }));
        pi.open();
        if (copy.next) await pi.branch(await pi.entryOf(copy.next));
        Object.assign(pi, { history: copy.history, turns: copy.turns, details: copy.details });
        for (const line of copy.history) if (line.requestId) pi.seen.add(line.requestId);
      } catch (error) {
        pi.close();
        this.items.delete(id);
        throw error;
      }
    }
    this.note('session.create', id, {
      ...(title ? { title } : {}), ...(pi.tree === 'main' ? {} : { tree: pi.tree }),
      ...(from ? { requestId: from.requestId, ...(from.session === 'main' ? {} : { forkOf: from.session }), fork: true } : {}),
    });
    this.showList();
    this.emitSync(id);
  }
  emitSync(id) {
    const pi = this.find(id);
    pi.emit({ type: 'chat.sync', ...pi.sync(), history: id === 'main' ? undefined : pi.previous });
  }

  update({ session, title, approval, thinking, tree }) {
    const pi = this.find(session);
    if (tree) {
      pi.move(tree, this.options.pathOf(tree));
      this.emitSync(session);
    }
    if (approval || thinking) pi.update({ approval, thinking });
    if (title) {
      pi.title = title;
      this.showList();
    }
    this.note('session.update', session, {
      ...(title ? { title } : {}), ...(tree ? { tree } : {}), ...(approval ? { approval } : {}), ...(thinking ? { effort: thinking } : {}),
    });
  }

  /** 이 워크트리에서 일하는 대화가 있는지. 일하는 동안에는 브랜치를 바꾸지 않는다. */
  isBusyIn(tree) {
    return [...this.items.values()].some((pi) => pi.tree === tree && pi.active);
  }

  /** 목록에서만 지운다. 이미 남긴 기록과 고친 파일은 그대로 있다. */
  remove(session) {
    const pi = this.find(session);
    if (pi.active) pi.cancel(pi.active.id);
    pi.close();
    pi.queue = [];
    if (session === 'main') pi.removed = true;
    else this.items.delete(session);
    this.note('session.remove', session, {});
    this.showList();
  }

  async undo({ session, requestId }) {
    const pi = this.find(session);
    this.makeRoom(pi);
    await pi.undo(requestId);
  }

  close() {
    for (const pi of this.items.values()) pi.close();
  }
}
