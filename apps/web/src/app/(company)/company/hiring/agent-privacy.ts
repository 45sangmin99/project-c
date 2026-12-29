import { jobStep } from '../../../../lib/hiring-plan';
import type { Context, Finding } from './agent-tools';
import { searchSource } from './agent-intent';

const PRIVACY_REQUEST =
  /(?:개인\s*정보|이름|성명|실명|신상|연락처|이메일|전화번호)\s*(?:은|는|을|를|도)?\s*(?:빼고|빼줘|빼|제외(?:하고)?|가리고|가려|숨기고|숨겨|없이|말고|삭제|마스킹|비공개|(?:노출|표시|공개|포함)\s*하지|보여\s*주지|안\s*보이게)|(?:익명|가명|비식별)(?:으?로)?/;

export function requestsPrivacy(
  question: string,
  previous?: Finding[],
): boolean {
  const text = question.replace(/\s/g, '');
  if (PRIVACY_REQUEST.test(text) || /이름대신|식별자만/.test(text)) {
    return true;
  }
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
    question.replace(new RegExp(PRIVACY_REQUEST, 'g'), ' ').trim() || question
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
      .replace(/(?:01|\+82[-. ]?1)\d[-. ]?\d{3,4}[-. ]?\d{4}/g, '[전화번호]');
    for (const name of names)
      if (text.includes(name)) text = text.replaceAll(name, '지원자');
    return text;
  }
  return results.map((result): Finding => {
    // 원문, 초안, 검색 조건 및 이후 추가되는 필드는 익명 응답에 복사하지 않는다.
    const safe: Finding = {
      step: jobStep.parse({ show: 'summary' }),
      ids: [],
      summary: '',
      anonymous: true,
      details: [],
      openApplication: false,
      previewAction: false,
      boardSelection: false,
      mail: false,
    };
    if (result.openApplication) {
      return {
        ...safe,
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
      ...safe,
      ids: result.ids,
      sourceIds: result.sourceIds,
      remainingExcluded: result.remainingExcluded,
      summary: [summary, ...rows, action].filter(Boolean).join('\n'),
      text,
    };
  });
}
