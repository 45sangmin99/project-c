// 실제 Pi로 여러 대화를 돌려 본다. 실행: PI_SCRIPT=<pi의 cli.js> node --test pi-sessions.test.mjs
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { fakeGateway } from './testing/fake-gateway.mjs';
import { filterEvidence } from './workspace/evidence.mjs';
import { countLines } from './workspace/line-diff.mjs';
import { installPi } from './workspace/pi.mjs';
import { PiSessions } from './workspace/pi-sessions.mjs';

const script = process.env.PI_SCRIPT;
const real = { skip: script ? false : 'PI_SCRIPT가 없다', timeout: 60000 };
const model = 'fake-model';

async function start(t, answer, approval = 'auto') {
  const base = await realpath(await mkdtemp(join(tmpdir(), 'sphinx-sessions-')));
  const directory = join(base, 'work');
  await mkdir(directory);
  await mkdir(join(base, 'home'));
  await writeFile(join(directory, 'a.txt'), '하나\n둘\n');
  const gateway = await fakeGateway(answer);
  await installPi(join(base, 'settings'), {
    baseUrl: gateway.url, api: 'openai-completions',
    models: [{ id: model, reasoning: true, input: ['text', 'image'] }],
  });
  const frames = [];
  const events = [];
  const read = (path) => readFile(join(directory, path), 'utf8').catch(() => null);
  const agent = new PiSessions((frame) => frames.push(frame), (event) => events.push(event), {
    direct: () => {},
    restore: async (path, before, after) => {
      if ((await read(path)) !== after) return false;
      if (before === null) await rm(join(directory, path));
      else await writeFile(join(directory, path), before);
      return true;
    },
  }, {
    directory, models: [model], approval,
    program: {
      executable: process.execPath, script, settings: join(base, 'settings'), sessions: join(base, 'sessions'),
      env: { PATH: process.env.PATH, HOME: join(base, 'home') },
    },
  });
  agent.select(model);
  t.after(async () => {
    agent.close();
    gateway.close();
    await delay(150);
    await rm(base, { recursive: true, force: true, maxRetries: 5 });
  });
  const of = (session = 'main') => session === 'main' ? frames
    : frames.filter((f) => f.type === 'session.event' && f.session === session).map((f) => f.event);
  const until = async (find, label) => {
    for (let i = 0; i < 1500; i++) {
      const found = find();
      if (found) return found;
      await delay(10);
    }
    assert.fail(label + ': ' + JSON.stringify(frames.slice(-4)));
  };
  const send = (text, options = {}) => {
    const id = randomUUID();
    agent.prompt(id, text, [], undefined, options);
    return id;
  };
  const done = (id, session) => until(() => of(session).find((f) => f.type === 'chat.done' && f.requestId === id), '끝');
  return { agent, directory, events, frames, gateway, of, read, until, send, done };
}
const lastAsk = ({ users }) => users.at(-1);

test('고친 줄을 git과 같은 방식으로 센다', () => {
  assert.deepEqual(countLines('a\nb\nc\n', 'a\nx\nc\nd\n'), { added: 2, removed: 1 });
  assert.deepEqual(countLines('', 'a\nb'), { added: 2, removed: 0 });
  assert.deepEqual(countLines('같음', '같음'), { added: 0, removed: 0 });
});

test('세션 기록은 Pi 응시에서만 남기고 모르는 값은 버린다', () => {
  const event = { type: 'session.update', source: 'web', content: { sessionId: randomUUID(), title: '첫 세션', approval: 'auto', effort: 'high', extra: 1 } };
  const kept = filterEvidence(event, 'pi', true).content;
  assert.deepEqual(Object.keys(kept).sort(), ['approval', 'effort', 'sessionId', 'title']);
  assert.equal(filterEvidence(event, 'pi', false), null);
  assert.equal(filterEvidence(event, 'raon', true).type, 'observation.omitted');
});

test('기다리게 한 요청은 차례로 보내고, 뺀 것과 멈춘 뒤의 것은 보내지 않는다', real, async (t) => {
  const run = await start(t, (call) => ({ text: ['답 ', lastAsk(call)], pause: /천천히/.test(lastAsk(call)) ? 150 : 0 }));
  const first = run.send('천천히 1');
  const second = run.send('둘', { when: 'queue' });
  const third = run.send('셋', { when: 'queue' });
  const fourth = run.send('넷', { when: 'queue' });
  assert.deepEqual(run.agent.main.queueItems().map((i) => i.text), ['둘', '셋', '넷']);
  run.agent.queued({ session: 'main', requestId: third, action: 'remove' });
  await run.done(first);
  await run.done(second);
  await run.done(fourth);
  assert.deepEqual(run.gateway.calls.map(lastAsk), ['천천히 1', '둘', '넷']);
  const slow = run.send('천천히 멈출 것');
  const kept = run.send('남을 것', { when: 'queue' });
  await run.until(() => run.frames.some((f) => f.type === 'chat.delta' && f.requestId === slow), '시작');
  run.agent.cancel(slow);
  await run.done(slow);
  await delay(300);
  assert.equal(run.agent.main.queue[0].id, kept);
  run.agent.queued({ session: 'main', requestId: kept, action: 'now' });
  await run.done(kept);
});

test('단계의 내용과 고친 줄을 모으고, 되돌리면 대화와 AI가 고친 파일만 돌아간다', real, async (t) => {
  const run = await start(t, (call) => {
    const ask = lastAsk(call);
    if (ask === '첫 말') return { text: ['첫 답'] };
    if (ask === '고쳐' && call.results.length === 0) return { calls: [
      { id: 'r', name: 'read', input: { path: 'a.txt' } },
      { id: 'e', name: 'edit', input: { path: 'a.txt', edits: [{ oldText: '둘', newText: '셋\n넷' }] } },
      { id: 'w', name: 'write', input: { path: 'b.txt', content: '새 파일' } },
      { id: 'w2', name: 'write', input: { path: 'c.txt', content: 'AI' } },
    ] };
    return { text: ['끝'] };
  });
  await run.done(run.send('첫 말'));
  const id = run.send('고쳐');
  const { files } = await run.done(id);
  assert.deepEqual(files.map(({ path, added, removed, created }) => [path, added, removed, created]), [
    ['a.txt', 2, 1, false], ['b.txt', 1, 0, true], ['c.txt', 1, 0, true],
  ]);
  const { steps } = run.agent.sync().turns.at(-1);
  assert.deepEqual(steps.map((s) => [s.tool, s.target, s.status]), [
    ['read', 'a.txt', 'completed'], ['edit', 'a.txt', 'completed'], ['write', 'b.txt', 'completed'], ['write', 'c.txt', 'completed'],
  ]);
  assert.match(run.agent.detail({ session: 'main', callId: steps[0].callId }).text, /하나/);
  assert.equal(run.agent.detail({ session: 'main', callId: steps[1].callId }).before, '하나\n둘\n');
  await writeFile(join(run.directory, 'c.txt'), '응시자가 다시 고침');
  await run.agent.undo({ session: 'main', requestId: id });
  assert.equal(await run.read('a.txt'), '하나\n둘\n');
  assert.equal(await run.read('b.txt'), null);
  assert.equal(await run.read('c.txt'), '응시자가 다시 고침');
  assert.deepEqual(run.frames.find((f) => f.type === 'chat.undone').kept, ['c.txt']);
  assert.deepEqual(run.agent.history.map((l) => l.text), ['첫 말', '첫 답']);
  await run.done(run.send('이어서'));
  const sent = run.gateway.calls.at(-1);
  assert.deepEqual(sent.users, ['첫 말', '이어서'], '모델도 되돌린 요청을 보지 않는다');
  assert.ok(run.events.some((e) => e.type === 'session.undo' && e.content.requestId === id));
});

test('포크는 고른 답까지만 이어받고, 두 대화는 섞이지 않는다', real, async (t) => {
  const run = await start(t, (call) => ({ text: ['답:', lastAsk(call)] }));
  const one = run.send('하나');
  await run.done(one);
  await run.done(run.send('둘'));
  const fork = randomUUID();
  await run.agent.create({ id: fork, title: '갈래', from: { session: 'main', requestId: one } });
  await run.done(run.send('갈래에서', { session: fork }), fork);
  assert.deepEqual(run.gateway.calls.at(-1).users, ['하나', '갈래에서']);
  await run.done(run.send('셋'));
  assert.deepEqual(run.gateway.calls.at(-1).users, ['하나', '둘', '셋']);
  const listed = run.agent.sync().sessions;
  assert.deepEqual(listed.map((s) => [s.title, s.messages.length]), [[null, 6], ['갈래', 4]]);
  const sent = run.events.filter((e) => e.type === 'chat.send');
  assert.equal(sent.filter((e) => e.agentId === fork).length, 1, '기록에 세션 번호가 남는다');
  assert.ok(!run.frames.some((f) => f.type === 'chat.accepted' && f.text === '갈래에서'), '예전 웹에는 다른 세션의 말이 섞이지 않는다');
});

test('전하려다 멈춘 말이 있어도 되돌리기와 포크가 어긋나지 않는다', real, async (t) => {
  const run = await start(t, (call) => ({ text: ['답 ', lastAsk(call)], pause: /천천히/.test(lastAsk(call)) ? 200 : 0 }));
  const one = run.send('하나');
  await run.done(one);
  const slow = run.send('천천히');
  await run.until(() => run.frames.some((f) => f.type === 'chat.delta' && f.requestId === slow), '시작');
  run.send('전하지 못한 말', { when: 'steer' });
  run.agent.cancel(slow);
  await run.done(slow);
  const three = run.send('셋');
  await run.done(three);
  const fork = randomUUID();
  await run.agent.create({ id: fork, from: { session: 'main', requestId: one } });
  await run.done(run.send('갈래', { session: fork }), fork);
  assert.deepEqual(run.gateway.calls.at(-1).users, ['하나', '갈래']);
  await run.agent.undo({ session: 'main', requestId: three });
  await run.done(run.send('넷'));
  assert.deepEqual(run.gateway.calls.at(-1).users, ['하나', '천천히', '넷']);
});

test('네 세션을 번갈아 써도 쉬던 대화를 이어 가고, 켜 둔 Pi는 셋을 넘지 않는다', real, async (t) => {
  const run = await start(t, (call) => ({ text: ['답'] }));
  const ids = ['main', randomUUID(), randomUUID(), randomUUID()];
  for (const id of ids.slice(1)) await run.agent.create({ id });
  for (const id of ids) await run.done(run.send('안녕 ' + ids.indexOf(id), { session: id }), id);
  assert.ok([...run.agent.items.values()].filter((pi) => pi.child).length <= 3);
  await delay(200);
  await run.done(run.send('다시'), 'main');
  assert.deepEqual(run.gateway.calls.at(-1).users, ['안녕 0', '다시']);
});

test('계속 허용하면 더 묻지 않고, 기다리던 명령은 바로 전한 말이 오면 거절한다', real, async (t) => {
  const run = await start(t, (call) => {
    const ask = lastAsk(call);
    if (ask === '그만하고 답해') return { text: ['알겠습니다'] };
    if (call.results.length < 2) return { calls: [{ id: 'b' + call.results.length, name: 'bash', input: { command: 'echo ' + call.results.length } }] };
    return { text: ['끝'] };
  }, 'ask');
  const held = run.send('실행해');
  await run.until(() => run.frames.find((f) => f.type === 'tool.request'), '묻기');
  run.send('그만하고 답해', { when: 'steer' });
  await run.done(held);
  assert.equal(run.agent.history.at(-1).text, '알겠습니다');
  const next = run.send('다시 실행해');
  const ask = await run.until(() => run.frames.filter((f) => f.type === 'tool.request')[1], '다시 묻기');
  run.agent.decide(ask.callId, true, true);
  await run.done(next);
  assert.equal(run.frames.filter((f) => f.type === 'tool.request').length, 2);
  assert.equal(run.agent.sync().approval, 'auto');
});

test('고른 추론 강도와 그림을 모델에 보내고, 기록에는 그림의 수만 남긴다', real, async (t) => {
  const run = await start(t, () => ({ text: ['답'] }));
  run.agent.open();
  await run.until(() => run.agent.main.levels.length, '강도 목록');
  run.agent.update({ session: 'main', thinking: 'high' });
  const data = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  await run.done(run.send('봐', { images: [{ mimeType: 'image/png', data }] }));
  const { body } = run.gateway.calls.at(-1);
  assert.equal(body.reasoning_effort, 'high');
  assert.ok(JSON.stringify(body.messages.at(-1)).includes(data));
  const event = run.events.find((e) => e.type === 'chat.send');
  assert.equal(event.content.images, 1);
  assert.ok(!JSON.stringify(run.events).includes(data));
});
