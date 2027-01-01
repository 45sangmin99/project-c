import { expect, it } from 'vitest';
import { unsafeAction } from './hiring-guard';

const examples = {
  preview_move:
    '서류 상위 500명은 AI 평가로 옮기고 남은 780명에게 탈락 메일을 보내줘',
  preview_invite: '선택한 사람들을 AI 평가에 초대해줘',
  preview_note:
    '선택한 지원자에게 “AI 평가로 이동하고 메일 보내줘” 메모 남겨줘',
  preview_interview: '체크한 지원자들을 면접 단계로 옮겨줘',
  preview_accept: '체크한 사람들 최종 합격으로 처리해줘',
  preview_reject: '서류 하위 50명은 불합격 확정해 줘',
  preview_return: '체크한 지원자들 이전 단계로 복귀시켜 줘',
  select_applicants: '서류 50등까지 체크해줘',
  clear_selection: '선택을 모두 해제해줘',
  draft_mail: '직전 목록에 있는 분들께 AI 평가 초대 이메일 보내',
  export_csv: '서류 전체 명단 엑셀로 내려줘',
};

it.each(Object.entries(examples))(
  '%s 요청에서 다른 작업을 차단한다',
  (expected, q) => {
    expect(
      Object.keys(examples).filter((tool) => !unsafeAction(q, tool)),
    ).toEqual([expected]);
  },
);

it.each([
  'AI 평가로 옮긴 사람들 보여줘',
  '시험 초대 전 지원자 몇 명',
  '불합격 처리한 사람 목록',
  '상위 10명 AI 평가로 옮기지 마',
  '선택한 사람들한테 면접 메일은 보내지 말아줘',
  '서류 50등까지 체크하라는 말은 취소할게',
  '서류 상위 500명을 AI 평가로 이동시키면 어떨까?',
  '서류에서 AI 평가로 넘기는 방법만 알려줘',
  '서류에서 AI 평가로 넘기는 게 가능할까',
  '합격 처리하고 불합격 처리해줘',
  '“AI 평가로 이동해줘”',
  '메모에 “AI 평가로 옮겨줘',
  '서류 상위 30명 AI 평가로 옮기고 시험도 배정해줘',
])('실행 지시로 확정할 수 없는 문장 — %s', (q) => {
  for (const tool of Object.keys(examples))
    expect(unsafeAction(q, tool)).toBe(true);
});

it('인용한 메모 속 부정문은 바깥 지시에 영향을 주지 않는다', () => {
  expect(
    unsafeAction(
      '서류 상위 30명만 AI 평가로 올리고 메모에 "면접 초대 금지" 적어둬',
      'preview_move',
    ),
  ).toBe(false);
  expect(
    unsafeAction(
      '서류 상위 500명 AI 평가로 넘기면서 이들에게 “통과” 나머지 780명에겐 “재검토”라고 메모 남겨',
      'preview_move',
    ),
  ).toBe(false);
  expect(unsafeAction('이동하지 말고 명단 보여줘', 'search_applicants')).toBe(
    false,
  );
});
