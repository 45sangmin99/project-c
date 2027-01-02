export const verdicts = [
  { mark: '!!', label: '탁월한 판단', color: '#00786b' },
  { mark: '!', label: '좋은 판단', color: '#437744' },
  { mark: '✓', label: '일반 진행', color: '#59697d' },
  { mark: '?!', label: '아쉬운 판단', color: '#a75609' },
  { mark: '??', label: '치명적인 실수', color: '#b83737' },
] as const;

export function verdictLabel(mark: string, effect?: string) {
  if (mark === '—') return '근거 부족';
  if (mark === '✓' && effect === 'approved') return '진행 승인';
  if (mark === '?!' && effect === 'repeated') return '불필요한 반복';
  if (mark === '?!' && effect === 'skipped') return '놓친 선택';
  if (mark === '!' && effect === 'corrected') return '방향 수정';
  return verdicts.find((v) => v.mark === mark)?.label;
}
