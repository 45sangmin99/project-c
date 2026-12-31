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
