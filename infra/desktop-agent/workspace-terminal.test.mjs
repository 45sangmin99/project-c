import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Terminals } from './workspace/terminal.mjs';

const mark = (kind, value) => `\x1b]777;${kind};${value}\x07`;
// 셸의 history는 명령 끝에 줄바꿈을 붙여 준다.
const begin = (command) => mark('begin', Buffer.from(command + '\n').toString('base64'));

function open() {
  const sent = [];
  const recorded = [];
  const terminals = new Terminals((frame) => sent.push(frame), (event) => recorded.push(event));
  return { terminals, recorded, running: () => sent.filter((frame) => frame.type === 'terminal.running').map((frame) => frame.command), sent };
}

test('명령이 시작되고 끝날 때 화면에 실행 중인 명령을 알린다', () => {
  const { terminals, running, sent } = open();
  // 신호가 두 조각으로 나뉘어 와도 한 번만 알린다.
  const signal = begin('npm start');
  terminals.output('$ npm start\r\n' + signal.slice(0, 9));
  assert.deepEqual(running(), []);
  terminals.output(signal.slice(9) + 'listening\r\n');
  assert.deepEqual(running(), ['npm start']);
  assert.equal(terminals.state().shellCommand, 'npm start');
  terminals.output(mark('end', 130));
  assert.deepEqual(running(), ['npm start', null]);
  assert.equal(terminals.state().shellCommand, null);
  assert.equal(sent.filter((frame) => frame.type === 'terminal.output').map((frame) => frame.text).join(''),
    '$ npm start\r\nlistening\r\n');
});

test('비밀이 든 명령은 실행 중이라는 사실만 알린다', () => {
  const { terminals, running, sent, recorded } = open();
  terminals.output(begin('printenv'));
  assert.deepEqual(running(), ['']);
  assert.ok(!JSON.stringify([sent, recorded]).includes('printenv'));
});
