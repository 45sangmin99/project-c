import type { Context, Finding } from './agent-tools';
import { searchSource } from './agent-intent';

export function requestsPrivacy(
  question: string,
  previous?: Finding[],
): boolean {
  const text = question.replace(/\s/g, '');
  if (
    /익명|비식별|가명|개인정보(?:는|를)?(?:없이|빼|제외|가려|삭제|빼고|노출하지|숨겨)|(?:실명|이름|신상|연락처)(?:은|는|을|를)?(?:제외|가려|빼|숨겨|없이|말고|노출하지)|이름대신|식별자만/.test(
      text,
    )
  )
    return true;
  if (/실명으로|이름(?:도|을|과함께)?(?:보여|알려|표시|포함)/.test(text))
    return false;
  return (
    !!previous?.some((r) => r.anonymous) &&
    (searchSource(question) !== 'all' ||
      /이어서|계속|다시|동일|같은/.test(text))
  );
}

// 표시 방식에 관한 지시를 지원자 제외 조건으로 읽지 않는다.
export function withoutPrivacyRequest(question: string): string {
  return (
    question
      .replace(
        /(?:개인\s*정보|이름|실명|신상|연락처)\s*(?:은|는|을|를)?\s*(?:빼고|제외하고|가리고|숨기고|없이|말고|제외)|(?:익명|가명|비식별)(?:으?로)?/g,
        ' ',
      )
      .trim() || question
  );
}

// 익명 응답에는 지원자 상세 링크와 변경 버튼을 만들지 않는다. 이전 명단 참조는 내부 ID로만 유지한다.
export function anonymizeResults(results: Finding[], ctx: Context): Finding[] {
  const names = [
    ...new Set(ctx.people.map((p) => p.name).filter(Boolean)),
  ].sort((a, b) => b.length - a.length);
  function scrub(value: string): string {
    let text = value
      .replace(/[\w.+-]+@[\w.-]+/g, '[이메일]')
      .replace(/01\d[- ]?\d{3,4}[- ]?\d{4}/g, '[전화번호]');
    for (const name of names)
      if (text.includes(name)) text = text.replaceAll(name, '지원자');
    return text;
  }
  return results.map((result) => {
    if (result.openApplication) {
      return {
        ...result,
        openApplication: false,
        anonymous: true,
        ids: [],
        details: [],
        summary: '익명 조회에서는 지원서 원문을 열 수 없습니다.',
      };
    }
    const summary = scrub(result.summary);
    const show = result.step.show === 'list' || result.step.show === 'compare';
    const rows = show
      ? result.details
          .slice(0, result.listLimit ?? 5)
          .map((r, i) => '지원 건 ' + (i + 1) + ' · ' + scrub(r.label))
      : [];
    const action =
      result.step.action !== 'none'
        ? '익명 조회에서는 지원자 변경을 준비하지 않습니다.'
        : '';
    const text =
      !action && result.text && result.text !== result.summary
        ? scrub(result.text)
        : undefined;
    return {
      ...result,
      reply: undefined,
      assessmentSubject: undefined,
      step: { ...result.step, show: 'summary', action: 'none', who: undefined },
      summary: [summary, ...rows, action].filter(Boolean).join('\n'),
      text,
      table: undefined,
      anonymous: true,
      details: [],
      previewAction: false,
      batchMemo: undefined,
      remainingMemo: undefined,
      rejectionIds: undefined,
      mailDraft: undefined,
      boardSelection: false,
      destination: undefined,
      draft: undefined,
    };
  });
}
