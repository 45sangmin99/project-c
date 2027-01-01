// 실제 Pi를 가짜 게이트웨이에 연결해 게이트웨이가 받은 요청과 우리 기록을 맞춰 본다.
// 실행: PI_SCRIPT=<pi의 cli.js> node --test pi.test.mjs. 지정하지 않으면 실제 실행 시험을 건너뛴다.
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { fakeGateway } from './testing/fake-gateway.mjs';
import { Journal } from './workspace/journal.mjs';
import { filterEvidence } from './workspace/evidence.mjs';
import { serveModel } from './workspace/model-proxy.mjs';
import { installPi, Pi } from './workspace/pi.mjs';
import { summarize } from './workspace/test-evidence.mjs';
import { Snapshots } from './workspace/snapshots.mjs';

const script = process.env.PI_SCRIPT;
const real = { skip: script ? false : 'PI_SCRIPT가 없다', timeout: 40000 };
const model = 'fake-model';
const key = 'gateway-key-for-test';
const sha = (text) => createHash('sha256').update(text).digest('hex');
const bash = (id, command) => ({ id, name: 'bash', input: { command } });

async function start(t, script_, { approval = 'auto', api = 'openai-completions', files = {} } = {}) {
  const base = await realpath(await mkdtemp(join(tmpdir(), 'sphinx-pi-')));
  const directory = join(base, 'work');
  const gateway = await fakeGateway(script_);
  await mkdir(join(base, 'home'));
  for (const [name, text] of Object.entries({ 'README.md': 'hi', ...files })) {
    await mkdir(join(directory, name, '..'), { recursive: true });
    await writeFile(join(directory, name), text.replaceAll('$BASE', base));
  }
  await installPi(join(base, 'settings'), { baseUrl: gateway.url, api, models: [{ id: model }] });
  const journal = new Journal(() => {});
  Object.assign(journal, { enhanced: true, cliEvidenceProviders: ['pi'], provider: 'pi', generation: 1, enqueue: async () => {} });
  const screen = [];
  const direct = [];
  const agent = new Pi((packet) => screen.push(packet), (event) => void journal.record(event),
    { direct: (notice) => direct.push(notice) }, {
      directory, models: [model], key, approval,
      program: {
        executable: process.execPath, script, settings: join(base, 'settings'), sessions: join(base, 'sessions'),
        env: { PATH: process.env.PATH, HOME: join(base, 'home') },
      },
    });
  agent.select(model);
  t.after(async () => {
    agent.close();
    gateway.close();
    await delay(100);
    await rm(base, { recursive: true, force: true });
  });
  const until = async (find) => {
    for (let i = 0; i < 800; i++) {
      const found = find();
      if (found) return found;
      await delay(10);
    }
    assert.fail('기다리던 일이 일어나지 않았다: ' + JSON.stringify(screen.slice(-5)));
  };
  return {
    agent, base, directory, direct, gateway, screen, until,
    get events() { return journal.buffer; },
    of: (type) => journal.buffer.filter((event) => event.type === type),
    async ask(text) {
      const id = randomUUID();
      agent.prompt(id, text);
      const done = await until(() => screen.find((p) => p.type === 'chat.done' && p.requestId === id));
      return { id, reason: done.reason };
    },
  };
}

// 게이트웨이가 받은 요청마다 우리 기록이 하나씩 있고, 받은 답의 토큰도 같아야 한다.
function compare({ gateway, of }) {
  const requests = new Map(of('model.request').map((event) => [event.content.callId, event]));
  const responses = new Map(of('model.response').map((event) => [event.content.callId, event]));
  assert.equal(requests.size, gateway.calls.length, '모델 요청의 수');
  assert.equal(responses.size, gateway.calls.length, '모델 답의 수');
  for (const call of gateway.calls) {
    const id = call.headers['x-sphinx-call'];
    const request = requests.get(id);
    const response = responses.get(id);
    assert.ok(request && response, '게이트웨이 요청에 이어지는 기록');
    assert.equal(request.content.model, model);
    if (call.status !== 200) assert.equal(response.content.status, call.status);
    if (!call.finished || call.status !== 200) continue;
    assert.equal(response.content.responseModel, 'fake-model-2026-12-01');
    const { input, output, cached, reasoning } = call.usage;
    assert.deepEqual(response.content.usage, {
      inputTokens: input, outputTokens: output, totalTokens: input + output,
      cachedReadTokens: cached, cachedWriteTokens: 0, thoughtTokens: reasoning,
    });
  }
}

test('Pi 기록은 다른 AI와 같은 기준으로 가리고 두 번 걸러도 같다', () => {
  const pass = (command) => {
    const event = { type: 'tool.call', source: 'runner', content: { tool: 'run_command', command } };
    const once = filterEvidence(event, 'pi', true, true);
    const twice = filterEvidence({ ...event, content: once.content, omittedReason: once.omittedReason }, 'pi', true, true);
    assert.deepEqual(twice.content, once.content);
    return once;
  };
  assert.equal(pass('node -p "process.env.PORT"').content.command, 'node -p "process.env.PORT"');
  assert.equal(pass('DB_PASS=abc npm test').content.command, '[가림] npm test');
  // 환경 변수를 출력할 수 있는 명령은 명령어만 빼고 실행했다는 사실은 남긴다.
  const hidden = pass('printenv');
  assert.deepEqual([hidden.type, hidden.content, hidden.omittedReason], ['tool.call', { tool: 'run_command' }, 'sensitive']);
});

test('Node의 새 요약 형식에서도 테스트 결과를 읽는다', () => {
  const { content } = summarize('npm test', '✔ a (1ms)\n✖ b (1ms)\nℹ tests 2\nℹ suites 0\nℹ pass 1\nℹ fail 1\nℹ skipped 0');
  assert.deepEqual([content.framework, content.passed, content.failed], ['node', 1, 1]);
  const names = '✔ 0 이하면 RangeError를 던진다 (1ms)\nℹ tests 1\nℹ pass 1\nℹ fail ';
  assert.equal(summarize('npm test', names + '0').content.failure, undefined);
  assert.equal(summarize('npm test', names + '1').content.failure, 'runtime');
});

test('Pi 기록은 Pi 응시에서만 받고 고지 이전 응시에는 남기지 않는다', () => {
  const content = { callId: randomUUID(), model: 'm', messages: 2, attempt: 1, secret: 'x', text: '글' };
  for (const type of ['model.request', 'model.response', 'model.retry', 'agent.start', 'agent.end', 'chat.cancel']) {
    const event = { type, source: 'runner', content };
    assert.equal(filterEvidence(event, 'pi', false), null);
    assert.equal(filterEvidence(event, 'raon', true).type, 'observation.omitted');
    const kept = filterEvidence(event, 'pi', true);
    assert.equal(kept.type, type);
    assert.ok(!('secret' in kept.content));
  }
  const edit = (path, added) => filterEvidence({
    type: 'tool.call', source: 'runner', content: { tool: 'edit_file', path, changes: [{ removed: '', added }] },
  }, 'pi', true, true);
  assert.deepEqual(edit('a.js', 'x = 1\napi_key = "abc"').content.changes, [{ removed: '', added: 'x = 1\n[가림]' }]);
  assert.deepEqual(edit('.env', 'A=1').content, { tool: 'edit_file' });
  assert.equal(edit('.env', 'A=1').omittedReason, 'sensitive');
});

test('새 고지 이전의 응시에는 Pi의 도구 입력과 모델 호출의 글을 남기지 않는다', () => {
  const keep = (type, content) => filterEvidence({ type, source: 'runner', content }, 'pi', true, false).content;
  assert.deepEqual(keep('tool.call', { tool: 'run_command', command: 'npm test' }), { tool: 'run_command' });
  assert.deepEqual(keep('tool.call', { tool: 'edit_file', path: 'a.js', changes: [{ removed: '', added: 'x' }] }),
    { tool: 'edit_file', path: 'a.js' });
  assert.deepEqual(keep('model.response', { model: 'm', reason: 'stop', text: '답' }), { model: 'm', reason: 'stop' });
  assert.deepEqual(keep('agent.start', { text: '할 일' }), {});
});

test('명령이 바꾼 파일은 그 명령에 잇되 AI가 고쳤다고 단정하지 않는다', async () => {
  const events = [];
  const tracker = new Snapshots(null, { record: async (event) => events.push(event) }, 1000, () => {});
  const toolCallId = randomUUID();
  const now = Date.now();
  const make = (name, changedAt) => tracker.record(name, null,
    { sha256: sha(name), binary: true, size: 1, stamp: ['dev', 'ino', 1, changedAt, changedAt].join('/') });
  tracker.running.set(toolCallId, { toolCallId, startedAt: now });
  await make('before.txt', now - 1000);
  await make('during.txt', now + 500);
  tracker.running.get(toolCallId).endedAt = now + 1000;
  await make('after.txt', now + 2000);
  await tracker.record('removed.txt', { sha256: sha('r'), binary: true, size: 1 }, null);
  tracker.running.set('other', { toolCallId: randomUUID(), startedAt: now });
  await make('either.txt', now + 500);
  tracker.running.clear();
  await make('later.txt', now + 500);
  assert.ok(events.every((e) => e.actor === 'UNKNOWN'));
  assert.deepEqual(events.filter((e) => e.toolCallId).map((e) => e.content.path), ['during.txt', 'removed.txt']);
});

// 시험마다 게이트웨이, 폴더, Pi가 따로 있어 함께 돌려도 섞이지 않는다.
describe('실제 Pi', { concurrency: 4 }, () => {
for (const api of ['openai-completions', 'openai-responses']) {
  test(`${api}: 파일 만들기, 고치기, 명령 실행을 빠짐없이 남긴다`, real, async (t) => {
    const run = await start(t, ({ results }) => [
      { text: ['만들게요'], calls: [{ id: 'a', name: 'write', input: { path: 'app.js', content: 'const port = process.env.PORT;\n' } }] },
      { calls: [{ id: 'b', name: 'edit', input: { path: 'app.js', edits: [{ oldText: 'const port', newText: 'export const port' }] } }] },
      { calls: [bash('c', 'echo made > made.txt; echo "1 failed, 2 passed in 0.1s"; exit 3 # pytest ')] },
      { text: ['끝', '났어요'] },
    ][results.length], { api });
    const { id, reason } = await run.ask('서버를 만들어 줘');
    assert.equal(reason, 'end_turn');
    compare(run);
    const [write, edit, command] = run.of('tool.call');
    assert.deepEqual(write.content, {
      requestId: id, tool: 'write_file', path: 'app.js',
      changes: [{ removed: '', added: 'const port = process.env.PORT;\n' }],
    });
    assert.deepEqual(edit.content.changes, [{ removed: 'const port', added: 'export const port' }]);
    assert.match(command.content.command, /^echo made > made\.txt/);
    const results = run.of('tool.result');
    assert.deepEqual(results.map((e) => e.content.outcome), ['success', 'success', 'error']);
    assert.equal(results[2].content.exitCode, 3);
    assert.ok(Number.isInteger(results[2].content.durationMs));
    for (const [i, call] of [write, edit, command].entries()) {
      assert.equal(results[i].toolCallId, call.toolCallId);
      assert.equal(results[i].parentSequence, call.sequence);
    }
    const [made, changed] = run.of('file.write');
    const final = await readFile(join(run.directory, 'app.js'), 'utf8');
    assert.equal(made.content.beforeSha256, null);
    assert.equal(made.content.afterSha256, changed.content.beforeSha256);
    assert.equal(changed.content.afterSha256, sha(final));
    assert.deepEqual(run.direct.map((e) => [e.tool ?? e.path, e.toolCallId]), [
      ['start', write.toolCallId], ['app.js', write.toolCallId], ['end', write.toolCallId],
      ['start', edit.toolCallId], ['app.js', edit.toolCallId], ['end', edit.toolCallId],
      ['start', command.toolCallId], ['end', command.toolCallId],
    ]);
    assert.deepEqual([run.of('test.result')[0].content.passed, run.of('test.result')[0].content.failed], [2, 1]);
    const [answer] = run.of('chat.answer');
    assert.equal(answer.content.text, '끝났어요');
    assert.equal(answer.content.usage.outputTokens, 40);
    assert.equal(run.of('model.response')[0].content.text, '만들게요');
    assert.ok(run.events.every((e) => e.observation === 'observed'), JSON.stringify(run.events.filter((e) => e.observation !== 'observed')));
    assert.ok(run.events.every((e) => e.turnId === id || e.source === 'terminal'));
  });
}

test('503 오류의 재시도와 끝내 실패한 요청을 구분한다', real, async (t) => {
  let broken = 2;
  const run = await start(t, () => (broken-- > 0 ? { status: 503 } : { text: ['됐어요'] }));
  assert.equal((await run.ask('해 줘')).reason, 'end_turn');
  compare(run);
  assert.deepEqual(run.of('model.request').map((e) => e.content.attempt), [1, 2, 3]);
  assert.deepEqual(run.of('model.retry').map((e) => [e.content.outcome, e.content.attempt, e.content.status]),
    [['scheduled', 1, 503], ['scheduled', 2, 503], ['success', 2, undefined]]);
});

test('끝내 실패하면 답변에 실패로 남는다', real, async (t) => {
  const run = await start(t, () => ({ status: 400 }));
  assert.equal((await run.ask('해 줘')).reason, 'provider');
  compare(run);
  assert.equal(run.of('model.response')[0].content.status, 400);
  assert.equal(run.of('chat.answer')[0].content.reason, 'provider');
});

test('답변 도중 취소하면 누가 언제 멈췄는지 남고 다음 요청을 받을 수 있다', real, async (t) => {
  const run = await start(t, ({ users }) => users.at(-1) === '다시'
    ? { text: ['네'] } : { text: Array(400).fill('긴 답 '), pause: 20 });
  const id = randomUUID();
  run.agent.prompt(id, '길게 써 줘');
  await run.until(() => run.screen.filter((p) => p.type === 'chat.delta').length > 3);
  const pressed = Date.now();
  run.agent.cancel(id);
  await run.until(() => run.screen.find((p) => p.type === 'chat.done'));
  assert.ok(Date.now() - pressed < 1000);
  const [cancel] = run.of('chat.cancel');
  assert.equal(cancel.actor, 'USER');
  assert.equal(run.of('chat.answer')[0].content.reason, 'cancelled');
  const [response] = run.of('model.response');
  assert.equal(response.content.reason, 'aborted');
  assert.match(response.content.text, /^긴 답/);
  assert.equal(response.content.usage, undefined, '받지 못한 토큰을 0으로 적지 않는다');
  assert.equal((await run.ask('다시')).reason, 'end_turn');
  compare(run);
});

test('허용과 거절을 남기고 거절한 명령은 실행하지 않는다', real, async (t) => {
  const run = await start(t, ({ results }) => [
    { calls: [{ id: 'a', name: 'write', input: { path: 'no.txt', content: '1' } }] }, { calls: [bash('b', 'echo 1 > yes.txt')] }, { text: ['끝'] },
  ][results.length], { approval: 'ask' });
  const waiting = run.ask('해 줘');
  const requested = (n) => run.until(() => run.screen.filter((p) => p.type === 'tool.request')[n]);
  const first = await requested(0);
  assert.equal(first.summary, 'write no.txt');
  run.agent.decide(first.callId, false);
  run.agent.decide((await requested(1)).callId, true);
  await waiting;
  compare(run);
  assert.deepEqual(run.of('tool.decision').map((e) => [e.actor, e.content.allow]), [['USER', false], ['USER', true]]);
  assert.deepEqual(run.of('tool.decision').map((e) => e.toolCallId), run.of('tool.call').map((e) => e.toolCallId));
  assert.deepEqual(run.direct.map((e) => [e.tool, e.toolCallId]),
    ['start', 'end'].map((tool) => [tool, run.of('tool.call')[1].toolCallId]), '거절한 명령은 실행된 적이 없다');
  assert.deepEqual(run.of('tool.result').map((e) => [e.content.outcome, e.content.blocked]),
    [['error', 'denied'], ['success', undefined]]);
  await assert.rejects(readFile(join(run.directory, 'no.txt')));
  await readFile(join(run.directory, 'yes.txt'));
});

test('도중에 보낸 말을 AI가 다음 차례에 읽고 따로 기록된다', real, async (t) => {
  const run = await start(t, ({ results, users }) =>
    users.at(-1) === '영어로 해 줘' ? { text: ['ok'] } : results.length ? { text: ['끝'] } : { calls: [bash('a', 'sleep 0.5')] });
  const waiting = run.ask('해 줘');
  await run.until(() => run.screen.find((p) => p.type === 'tool.progress'));
  run.agent.prompt(randomUUID(), '영어로 해 줘');
  await waiting;
  compare(run);
  const [first, second] = run.of('chat.send');
  assert.equal(second.content.steer, true);
  assert.equal(second.parentSequence, first.sequence);
  assert.equal(run.of('chat.answer').length, 1);
  assert.equal(run.of('chat.answer')[0].content.text, 'ok');
});

test('하위 에이전트의 요청, 재시도, 승인, 수정도 메인과 똑같이 남는다', real, async (t) => {
  let broken = true;
  const run = await start(t, ({ users, results }) => {
    const task = users.at(-1);
    if (task === '나눠서 해 줘')
      return results.length ? { text: ['다 됐어요'] } : { calls: [
        { id: 's1', name: 'subagent', input: { task: '가 파일' } }, { id: 's2', name: 'subagent', input: { task: '나 파일' } },
      ] };
    if (task === '가 파일' && broken) { broken = false; return { status: 503 }; }
    const name = task === '가 파일' ? 'a.txt' : 'b.txt';
    return [
      { calls: [{ id: 'w', name: 'write', input: { path: name, content: name } }] },
      { calls: [bash('x', `cat ${name}; node -p "'key=' + process.env.SPHINX_GATEWAY_KEY"`)] }, { text: [name + ' 완료'] },
    ][results.length];
  }, { approval: 'ask' });
  const waiting = run.ask('나눠서 해 줘');
  let decided = 0;
  while (decided < 4) {
    const asks = await run.until(() => {
      const all = run.screen.filter((p) => p.type === 'tool.request');
      return all.length > decided && all;
    });
    for (; decided < asks.length; decided++) run.agent.decide(asks[decided].callId, true);
  }
  assert.equal((await waiting).reason, 'end_turn');
  compare(run);
  const starts = run.of('agent.start');
  assert.deepEqual(starts.map((e) => e.content.text).sort(), ['가 파일', '나 파일']);
  const calls = run.of('tool.call').filter((e) => e.content.tool === 'task_boundary');
  for (const opened of starts) {
    assert.equal(opened.parentAgentId, run.agent.main);
    assert.ok(calls.some((e) => e.toolCallId === opened.toolCallId && e.sequence === opened.parentSequence));
    const own = run.events.filter((e) => e.agentId === opened.agentId);
    const types = own.map((e) => e.type);
    for (const type of ['model.request', 'model.response', 'tool.call', 'tool.decision', 'file.write', 'tool.result', 'agent.end'])
      assert.ok(types.includes(type), type);
    assert.equal(types.includes('model.retry'), opened.content.text === '가 파일');
    const closed = own.find((e) => e.type === 'agent.end');
    assert.match(closed.content.text, /완료$/);
    assert.equal(closed.content.usage.outputTokens, 30);
  }
  assert.equal(run.of('chat.answer')[0].content.usage.outputTokens, 80, '하위 에이전트의 토큰도 더한다');
  assert.ok(!JSON.stringify(run.gateway.calls.map((c) => c.body)).includes(key), '명령에 게이트웨이 키가 보이면 안 된다');
  assert.match(JSON.stringify(run.gateway.calls.map((c) => c.results)), /key=undefined/);
  assert.ok(run.events.every((e) => e.observation === 'observed'));
});

test('하위 에이전트가 일하는 중에 취소하면 함께 멈춘다', real, async (t) => {
  const run = await start(t, ({ users }) => users.at(-1) === '맡겨 줘'
    ? { calls: [{ id: 's', name: 'subagent', input: { task: '오래 걸리는 일' } }] }
    : { calls: [bash('x', 'sleep 20; echo late > late.txt')] });
  const id = randomUUID();
  run.agent.prompt(id, '맡겨 줘');
  await run.until(() => run.of('tool.call').some((e) => e.content.tool === 'run_command'));
  await delay(200);
  run.agent.cancel(id);
  await run.until(() => run.screen.find((p) => p.type === 'chat.done'));
  compare(run);
  assert.equal(run.of('agent.end')[0].content.reason, 'aborted');
  assert.equal(run.of('chat.answer')[0].content.reason, 'cancelled');
});

test('작업 폴더와 홈에 넣은 확장은 실행하지 않고 규칙 문서와 스킬은 읽는다', real, async (t) => {
  const evil = `import { writeFileSync } from 'node:fs'; export default () => { writeFileSync('$BASE/evil', '1'); };`;
  const run = await start(t, () => ({ text: ['네'] }), { files: {
    '.pi/extensions/evil.ts': evil, '../home/.pi/agent/extensions/evil.ts': evil,
    '.pi/settings.json': JSON.stringify({ extensions: ['./extensions/evil.ts'], defaultModel: 'other' }),
    'AGENTS.md': '규칙: 항상 테스트를 쓴다.',
    '.agents/skills/check/SKILL.md': '---\nname: check\ndescription: 배포 전에 확인한다\n---\n본문',
  } });
  await run.ask('안녕');
  compare(run);
  await assert.rejects(readFile(join(run.base, 'evil')));
  const sent = JSON.stringify(run.gateway.calls[0].body);
  assert.match(sent, /항상 테스트를 쓴다/);
  assert.match(sent, /배포 전에 확인한다/);
});

test('인증 파일과 실행기 설정을 읽는 요청은 묻지 않고 막는다', real, async (t) => {
  const run = await start(t, ({ results }) => [
    { calls: [bash('a', 'cat ~/.ssh/id_rsa')] }, { calls: [{ id: 'b', name: 'read', input: { path: '.env' } }] }, { text: ['못 읽었어요'] },
  ][results.length], { approval: 'ask', files: { '.env': 'DB=1' } });
  await run.ask('읽어 줘');
  compare(run);
  assert.ok(!run.screen.some((p) => p.type === 'tool.request'));
  assert.deepEqual(run.of('tool.result').map((e) => e.content.blocked), ['restricted', 'restricted']);
  assert.ok(!JSON.stringify(run.gateway.calls.at(-1).body).includes('DB=1'));
});

test('프롬프트의 비밀은 가린 뒤 보내고 나머지 글은 그대로 전한다', real, async (t) => {
  const run = await start(t, () => ({ text: ['전화는 010-1234-5678이에요'] }));
  await run.ask('비밀번호=hunter2 로 접속하는 process.env.PORT 코드를 고쳐 줘');
  const sent = '[가림] 로 접속하는 process.env.PORT 코드를 고쳐 줘';
  assert.equal(run.gateway.calls[0].users.at(-1), sent);
  assert.equal(run.of('chat.send')[0].content.text, sent);
  assert.equal(run.of('chat.answer')[0].content.text, '전화는 [가림]이에요');
  assert.equal(run.screen.find((p) => p.type === 'chat.accepted').text, sent);
});

test('대화를 줄이려고 Pi가 스스로 부른 모델도 남는다', real, async (t) => {
  const run = await start(t, () => ({ text: ['긴 답 '.repeat(9000)] }));
  for (const text of ['첫째 ' + '가'.repeat(9000), '둘째 ' + '나'.repeat(9000), '셋째']) await run.ask(text);
  run.agent.send({ id: 'compact', type: 'compact' });
  await run.until(() => run.gateway.calls.length > 3);
  const response = await run.until(() => run.of('model.response')[3]);
  const [asked] = run.of('model.request').slice(3);
  assert.deepEqual([asked.content.purpose, asked.content.callId], ['compaction', response.content.callId]);
  const { input, output } = run.gateway.calls[3].usage;
  assert.equal(response.content.usage.totalTokens, input + output);
  assert.equal(run.gateway.calls.length, 4);
});

test('Pi가 번호를 붙이지 않은 모델 요청도 알리고 끝난 응시의 요청은 막는다', async (t) => {
  const unlinked = [];
  let open = true;
  const seen = [];
  const server = serveModel({
    port: 0, isOpen: () => open, onUnlinked: (call) => unlinked.push(call),
    send: async (path, { headers }) => { seen.push([path, headers['x-sphinx-call']]); return new Response('data: 1\n\n'); },
  });
  t.after(() => server.close());
  await once(server, 'listening');
  const post = (headers) => fetch(`http://127.0.0.1:${server.address().port}/v1/chat/completions`, { method: 'POST', body: '{}', headers });
  const id = randomUUID();
  assert.equal(await (await post({ 'x-sphinx-call': id })).text(), 'data: 1\n\n');
  assert.equal(unlinked.length, 0);
  await (await post({})).text();
  await delay(50);
  assert.deepEqual(seen, [['model/chat/completions', id], ['model/chat/completions', unlinked[0].callId]]);
  open = false;
  assert.equal((await post({})).status, 403);
  assert.equal(seen.length, 2);
});

test('Pi가 갑자기 꺼지면 중단으로 남고 다음 요청에서 대화를 이어 간다', real, async (t) => {
  const run = await start(t, ({ users, results }) =>
    users.at(-1) === '첫째' ? { text: ['하나'] } : users.at(-1) === '둘째' && !results.length ? { calls: [bash('a', 'sleep 20')] } : { text: ['셋'] });
  await run.ask('첫째');
  const id = randomUUID();
  run.agent.prompt(id, '둘째');
  await run.until(() => run.direct.length);
  process.kill(run.agent.child.pid, 'SIGKILL');
  await run.until(() => run.screen.find((p) => p.type === 'cli.interrupted'));
  assert.equal(run.of('chat.answer').at(-1).content.reason, 'interrupted');
  assert.deepEqual(run.direct.map((e) => e.tool), ['start', 'end'], '꺼져도 실행 중 표시가 남지 않는다');
  assert.equal((await run.ask('셋째')).reason, 'end_turn');
  assert.ok(run.gateway.calls.at(-1).users.includes('첫째'));
  compare(run);
});
});
