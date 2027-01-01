import { expect, test } from 'vitest';
import {
  sampleProblems as PROBLEMS,
  findSampleProblem,
} from '../../app/sample-problems';
import {
  ANSWER,
  fileNameForCreation,
  changeText,
  TASK,
  getFiles,
  archiveStudio,
  createChat,
  createStudio,
  getContacts,
  type Studio,
  getFileError,
  getSource,
  getThread,
  studioSchema,
  updateChat,
  updateThread,
} from './solver';

test('풀이 화면에 선택한 문제의 자료와 담당자를 표시한다', () => {
  for (const item of PROBLEMS) {
    const problem = findSampleProblem(item.id);
    if (!problem) throw new Error(item.id);
    const files = getFiles(problem, createStudio());
    expect(files).toContainEqual({ name: ANSWER, text: '' });
    expect(files[0].text).toContain(problem.request);
    for (const material of problem.materials) {
      expect(files.find((file) => file.name === material.path)?.text).toContain(
        material.description,
      );
    }
    const contacts = getContacts(problem);
    expect(new Set(contacts.map((contact) => contact.person)).size).toBe(3);
    expect(contacts[0].person).toBe(problem.client);
    expect(contacts[0].detail).toBe(problem.request);
    expect(contacts[1].detail).toBe(TASK);
    expect(contacts[2].detail).toContain('점');
  }
});

test('담당자별 원문과 작성 중인 질문을 보존하고 인용은 선택한 대화에만 연결한다', () => {
  const [problem] = PROBLEMS;
  const [owner, planner] = getContacts(problem);
  const first = updateThread(createStudio(), {
    person: owner.person,
    draft: '이어서 묻기',
    turns: [{ time: 1, question: '원문', reply: '원문 내용' }],
  });
  const second = updateThread(first, {
    person: planner.person,
    draft: '',
    turns: [{ time: 2, question: '형식', reply: '제출 형식' }],
  });
  const source = { person: planner.person, index: 0 };
  const original = updateChat(second, {
    draft: '첫 탭',
    source,
    attachment: { name: 'notes.md', text: '배송 결제 기타' },
  });
  const switched = {
    ...original,
    active: 1,
    chats: [...original.chats, createChat()],
  };
  const sent = recordReply(updateChat(switched, { draft: '다른 대화' }), 3);
  const loaded = studioSchema.parse(JSON.parse(JSON.stringify(sent)));
  expect(loaded.chats[0]).toEqual(original.chats[0]);
  expect(loaded.chats[1].turns[0]).toMatchObject({
    file: null,
    source: null,
    question: '다른 대화',
  });
  expect(getThread(loaded, owner.person).draft).toBe('이어서 묻기');
  expect(getSource(loaded, loaded.chats[0].source)).toBe('제출 형식');
  const submitted = recordReply({ ...loaded, active: 0 }, 4);
  expect(submitted.chats[0].turns[0]).toMatchObject({
    file: 'notes.md',
    source,
  });
  expect(submitted.chats[0].turns[0].reply).toBe('서버 답변');
  expect(submitted.chats[0].attachment).toBeNull();
  expect(submitted.chats[0].source).toBeNull();
  expect(loaded.chats[0].draft).toBe('첫 탭');
});

test('제출 기록은 전송한 대화와 원문을 보관하고 미전송 초안과 첨부를 제외한다', () => {
  const studio = updateThread(createStudio(), {
    person: '기획 담당자',
    draft: '미전송 질문',
    turns: [{ time: 1, question: '작업', reply: '원문' }],
  });
  const source = { person: '기획 담당자', index: 0 };
  const sent = recordReply(updateChat(studio, { draft: '확인', source }), 2);
  const record = archiveStudio(
    updateChat(sent, {
      draft: '미전송 프롬프트',
      attachment: { name: 'notes.md', text: '미전송 메모' },
    }),
  );
  expect(getSource(record, record.chats[0].turns[0].source)).toBe('원문');
  expect(JSON.stringify(record)).not.toContain('미전송');
  expect(createStudio().threads).toHaveLength(0);
  expect(createStudio().chats[0].turns).toHaveLength(0);
});

test('파일 이름은 중복되거나 경로를 포함할 수 없다', () => {
  const studio = createStudio();
  for (const name of ['NOTES.md', '../example.md', '..', 'src/main.js']) {
    expect(getFileError(name, studio.files)).not.toBe('');
  }
  expect(getFileError('실험 기록.md', studio.files)).toBe('');
});

test('파일 이름에서 확장자가 없을 때만 .md를 추가한다', () => {
  const { files } = createStudio();
  expect(fileNameForCreation(' test ')).toBe('test.md');
  expect(fileNameForCreation('test.py')).toBe('test.py');
  expect(fileNameForCreation('demo.test.ts')).toBe('demo.test.ts');
  expect(fileNameForCreation('.env')).toBe('.env');
  for (const invalid of ['', '   ', 'notes', 'test.', '../test']) {
    expect(getFileError(fileNameForCreation(invalid), files)).not.toBe('');
  }
});

test('같은 풀이의 파일만 바꾸고 세션별 초안과 자료는 유지한다', () => {
  const problem = findSampleProblem('1007');
  if (!problem) throw Error('예시 문제가 없습니다.');
  const studio = {
    ...createStudio(),
    chats: [{ ...createChat(), draft: '초안' }, createChat()],
  };
  const file = { name: ANSWER, text: '답안' };
  const next = changeText(studio, file);
  expect(getFiles(problem, next)).toContainEqual(file);
  expect(studio.files[0].text).toBe('');
  expect(next.chats).toEqual(studio.chats);
  expect(changeText(next, { name: 'data/calls.csv', text: '쓰기' })).toEqual(
    next,
  );
  expect(archiveStudio(next).files).toContainEqual(file);
});

function recordReply(studio: Studio, time: number) {
  const chat = studio.chats[studio.active];
  return updateChat(studio, {
    ...createChat(),
    turns: [
      ...chat.turns,
      {
        question: chat.draft,
        reply: '서버 답변',
        time,
        file: chat.attachment?.name ?? null,
        source: chat.source,
      },
    ],
  });
}
