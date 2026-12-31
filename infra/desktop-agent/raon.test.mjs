import test from 'node:test';
import assert from 'node:assert/strict';
import { Raon } from './workspace/raon.mjs';

function setup() {
  const files = new Map([
    ['main.py', 'x = 1'],
    ['.env', 'PRIVATE=1'],
  ]);
  const events = [];
  const { promise, resolve } = Promise.withResolvers();
  const agent = new Raon(
    (e) => events.push(e),
    (e) => events.push(e),
    resolve,
    {
      running: () => true,
      list: async () =>
        [...files.keys()].map((path) => ({
          path,
          size: files.get(path).length,
        })),
      read: async (name) => files.get(name),
      edit: async (name, text) => files.set(name, text),
    },
  );
  return { agent, files, events, promise };
}
const result = {
  reply: '수정했습니다.',
  edits: [
    { name: 'main.py', text: 'x = 2' },
    { name: 'other.py', text: 'x = 3' },
  ],
};
test('등록하지 않은 공급사로 위장하지 않는다',()=>{
 const {agent}=setup();
 assert.deepEqual(agent.models,['raon-1-mini']);
 for(const tool of ['Codex','Claude Code'])assert.throws(()=>agent.select(tool),{code:'MODEL'});
});
  test(
    '실제 라온 모델과 파일 변경 기록을 남긴다',
    async () => {
      const { agent, files, events, promise } = setup();
      agent.select('raon-1-mini');
      agent.prompt('a', '수정해');
      const { input } = await promise;
      assert.deepEqual(input.files, [
        { name: 'main.py', text: 'x = 1', editable: true },
      ]);
      assert.equal(input.model, undefined);
      await agent.receive({ id: 'a', result });
      assert.equal(files.get('main.py'), 'x = 2');
      assert.equal(files.get('other.py'), 'x = 3');
      assert.equal(
        events.filter((e) => e.type === 'file.write' && e.actor === 'AI')
          .length,
        2,
      );
      assert.equal(
        events.find((e) => e.type === 'chat.answer').content.model,
        'raon-1-mini',
      );
      assert.equal(agent.active, null);
    },
  );
for (const mode of ['cancel', 'conflict', 'path']) {
  test(mode + ' 처리 후 작업 파일에 잘못된 쓰기가 없다', async () => {
    const { agent, promise, files } = setup();
    agent.select('raon-1-mini');
    agent.prompt('b', '수정해');
    await promise;
    if (mode === 'cancel') agent.cancel('b');
    if (mode === 'conflict') files.set('main.py', 'user');
    const expected = new Map(files);
    await agent.receive({
      id: 'b',
      result:
        mode === 'path'
          ? {
              ...result,
              edits: [...result.edits, { name: '../bad', text: 'x' }],
            }
          : result,
    });
    assert.deepEqual(files, expected);
  });
}

test('라온은 질문과 이력, 파일에서 민감한 값만 지우고 사본을 읽기 전용으로 전달한다',async()=>{
  const {agent,files,events,promise}=setup();
  agent.select('raon-1-mini');
  const raw='MAX_CREDITS=18\n# contact canary@example.org';
  files.set('main.py',raw);
  agent.prompt('a','JWT 인증 검증해줘, token=canary',[
    {role:'user',text:'검증 010-1111-2222'},
    {role:'agent',text:'Authorization: Bearer canary'}
  ]);
  const {input}=await promise;
  assert.equal(input.question,'JWT 인증 검증해줘, [가림]');
  assert.deepEqual(input.history,[{role:'user',content:'검증 [가림]'}]);
  assert.deepEqual(input.files,[{name:'main.py',text:'MAX_CREDITS=18\n# contact [가림]',editable:false}]);
  assert.ok(!JSON.stringify([events,input,agent.sync()]).includes('canary'));
  await agent.receive({id:'a',result});
  assert.equal(files.get('main.py'),raw);
  assert.ok(!files.has('other.py'));
  assert.equal(events.at(-1).reason,'interrupted');
});
test('가린 응답은 보존하되 치환자가 든 새 파일은 생성하지 않는다',async()=>{
  for(const edits of [[],[{name:'new.py',text:'key = "[가림]"'}]]) {
    const {agent,files,events,promise}=setup();
    agent.select('raon-1-mini');
    agent.prompt('a','테스트 추가');
    await promise;
    await agent.receive({id:'a',result:{reply:'검사 완료 canary@example.org',edits}});
    assert.ok(!files.has('new.py'));
    assert.ok(!JSON.stringify(events).includes('canary'));
    if (!edits.length) assert.equal(agent.history.at(-1).text,'검사 완료 [가림]');
  }
});
