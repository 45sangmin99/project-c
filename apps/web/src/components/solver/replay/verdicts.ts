export const verdicts = [
  { mark: '!!', label: '탁월한 판단', color: '#00786b' },
  { mark: '!', label: '좋은 판단', color: '#437744' },
  { mark: '!?', label: '흥미로운 판단', color: '#4855ae' },
  { mark: '✓', label: '일반 진행', color: '#59697d' },
  { mark: '?!', label: '아쉬운 판단', color: '#a75609' },
  { mark: '??', label: '치명적인 실수', color: '#b83737' },
] as const;

export function verdictLabel(mark: string, effect?: string) {
  if (mark === '✓' && effect === 'unclear') return '맥락 미확인';
  if (mark === '✓' && effect === 'approved') return '진행 승인';
  if (mark === '?!' && effect === 'repeated') return '불필요한 반복';
  if (mark === '?!' && effect === 'skipped') return '놓친 선택';
  if (mark === '!' && effect === 'corrected') return '방향 수정';
  return verdicts.find((v) => v.mark === mark)?.label;
}

export const essayLabels: Record<string, string> = {
  '!!': '탁월한 설명',
  '!': '근거 있는 설명',
  '!?': '검증이 남은 가설',
  '✓': '핵심 동작 설명',
  '?!': '핵심 설명 누락',
  '??': '실제 동작과 모순',
};
export function essayLabel(mark: string) {
  return essayLabels[mark];
}
