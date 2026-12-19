const test = require('node:test');
const assert = require('node:assert/strict');
const { directMessage } = require('./raon');

const friends = [
  { id: 'friend-2', name: '김현광' },
  { id: 'friend-4', name: '김하윤' }
];

test('질문을 부탁하면 일반 AI 답변 대신 친구 DM으로 처리한다', () => {
  for (const request of [
    '광씨한테 맥날 갈거냐고 물어봐줘',
    '현광 씨에게 맥날 갈 거냐고 물어 봐 줄래?',
    '김현광한테 맥날 갈 건지 좀 물어봐 줄 수 있어?'
  ]) {
    const action = directMessage(request, friends);
    assert.equal(action.recipient.id, 'friend-2');
    assert.equal(action.body, '맥날 갈 거야?');
  }
});

test('여러 명이면 질문을 보관하고 선택한 친구에게만 보낸다', () => {
  const prompt = directMessage('김씨한테 맥날 갈거냐고 물어봐줘', friends);
  assert.equal(prompt.recipient, undefined);
  const pending = { ids: prompt.pendingIds, body: prompt.pendingBody };
  const action = directMessage('2번', friends, pending);
  assert.equal(action.recipient.id, 'friend-4');
  assert.equal(action.body, '맥날 갈 거야?');
  assert.equal(directMessage('취소', friends, pending).recipient, undefined);
});

test('인용한 내용과 기존 보내기 요청을 보존한다', () => {
  assert.equal(directMessage('광씨한테 “몇 시?”라고 물어봐줘', friends).body, '몇 시?');
  assert.equal(directMessage('광씨한테 뭐하냐고 보내줘', friends).body, '뭐하냐?');
  assert.equal(directMessage('광씨한테 잘 자라고 전해줘', friends).body, '잘 자');
});

test('문구 상담과 부정문은 자동으로 전송하지 않는다', () => {
  for (const text of [
    '광씨한테 어떻게 물어보면 좋을까?',
    '광씨한테 어떻게 보내야 할지 말해줘',
    '광씨한테 맥날 갈거냐고 물어보지 마',
    '광씨한테 맥날 갈거냐고 물어봐?',
    '광씨한테 보낼 메시지를 추천해줘'
  ]) assert.ok(!directMessage(text, friends)?.recipient, text);
});
