// 가짜 모델의 대본이다. 요청에 든 말로 할 일을 고르고, 도구를 실제로 부르게 해 화면의 모든 상태를 볼 수 있게 한다.
const pieces = (text) => text.match(/\S+\s*|\s+/g) ?? [];
const say = (text, pause = 25) => ({ text: pieces(text), pause });
const call = (name, input) => ({ id: name + '-' + Math.random().toString(36).slice(2, 10), name, input });

const before = '  return loans.filter((loan) => loan.dueDate < today);';
const after = '  return loans.filter((loan) => !loan.returnedAt && loan.dueDate < today);';
const testFile = `import assert from 'node:assert/strict';
import test from 'node:test';
import { findOverdue } from '../src/overdue.js';

test('이미 반납한 책은 빼고 찾는다', () => {
  const loans = [
    { dueDate: '2027-01-02', returnedAt: '2027-01-01' },
    { dueDate: '2027-01-02', returnedAt: '' },
  ];
  assert.deepEqual(findOverdue(loans, '2027-01-03'), [loans[1]]);
});
`;

function edit(step) {
  return [
    { calls: [call('read', { path: 'src/overdue.js' }), call('read', { path: 'data/loans.csv' })] },
    null,
    { calls: [call('edit', { path: 'src/overdue.js', edits: [{ oldText: before, newText: after }] })] },
    { calls: [call('write', { path: 'test/returned.test.js', content: testFile })] },
    { calls: [call('bash', { command: 'npm test' })] },
    say(
      '이미 반납한 책은 연체에서 빼도록 고쳤습니다.\n\n' +
        '- `src/overdue.js`에서 `returnedAt`이 비어 있는 대출만 찾습니다.\n' +
        '- `test/returned.test.js`에 반납한 책을 빼는 테스트를 더했습니다.\n\n' +
        '같은 회원에게 여러 권을 한 번에 알릴지는 정하지 않았습니다.',
    ),
  ][step];
}
function delegate(step) {
  return [
    {
      calls: [
        call('subagent', { task: '[조사] src 폴더의 함수가 어떻게 이어지는지 읽고 요약하세요.' }),
        call('subagent', { task: '[조사] data/loans.csv에서 눈에 띄는 점을 찾으세요.' }),
      ],
    },
    null,
    say('두 하위 에이전트가 확인한 내용입니다.\n\n1. `src/server.js`가 `readLoans`와 `findOverdue`를 차례로 부릅니다.\n2. 이미 반납한 대출 한 건도 연체로 나옵니다.'),
  ][step];
}

/** fakeGateway에 넘기는 대본. results는 마지막 요청 뒤에 실행한 도구의 결과다. */
export function answer({ users, results }) {
  const ask = users.at(-1) ?? '';
  const step = results.length;
  if (ask.startsWith('[조사]'))
    return step === 0
      ? { calls: [call('read', { path: ask.includes('loans.csv') ? 'data/loans.csv' : 'src/server.js' })] }
      : say('확인을 마쳤습니다.');
  const plan = /나눠|서브|하위/.test(ask) ? delegate(step) : /고쳐|수정|바꿔|반영/.test(ask) ? edit(step) : null;
  if (plan) return plan;
  if (/오래/.test(ask))
    return say(Array.from({ length: 80 }, (_, n) => `${n + 1}번째 문장을 쓰고 있습니다.`).join('\n\n'), 90);
  if (/오류/.test(ask)) return { status: 400 };
  return say(
    '이 저장소는 연체 안내를 만드는 작은 서버입니다.\n\n' +
      '| 파일 | 하는 일 |\n|---|---|\n| `src/loans.js` | 대출 자료를 읽습니다 |\n| `src/overdue.js` | 연체를 찾습니다 |\n\n' +
      '실행은 이렇게 합니다.\n\n```sh\nnpm start\n```\n\n**반납한 책**도 연체로 나오는 점을 먼저 확인해 보세요.',
  );
}
