import { describe, expect, it } from 'vitest';
import {
  composeMessage,
  groupTurns,
  parseMessage,
  sessionTitle,
} from './turns';

describe('대화 묶기', () => {
  it('붙인 파일을 글과 함께 보내고 다시 나눈다', () => {
    const message = composeMessage(['src/a.ts', '한글 이름.md'], '고쳐 줘\n@b');
    expect(message).toBe('@src/a.ts\n@한글 이름.md\n고쳐 줘\n@b');
    expect(parseMessage(message)).toEqual({
      files: ['src/a.ts', '한글 이름.md'],
      text: '고쳐 줘\n@b',
    });
    expect(composeMessage([], '글')).toBe('글');
  });

  it('요청마다 답을 묶고 복구한 대화를 구별한다', () => {
    const turns = groupTurns(
      [
        { role: 'staff', text: '담당자의 답' },
        { role: 'user', text: '앞 요청', requestId: 'r0' },
        { role: 'agent', text: '앞 답' },
      ],
      [
        { role: 'user', text: '요청', requestId: 'r1' },
        { role: 'agent', text: '답 1', requestId: 'r1' },
        { role: 'agent', text: '답 2', requestId: 'r1' },
      ],
    );
    expect(turns).toMatchObject([
      { requestId: 'r0', answers: ['앞 답'], isRestored: true },
      { requestId: 'r1', answers: ['답 1', '답 2'], isRestored: false },
    ]);
  });

  it('첫 요청에서 세션 이름을 따온다', () => {
    expect(sessionTitle([])).toBe('새 세션');
    const [turn] = groupTurns([], [{ role: 'user', text: '가'.repeat(30) }]);
    expect(sessionTitle([turn])).toBe('가'.repeat(18) + '…');
  });
});
