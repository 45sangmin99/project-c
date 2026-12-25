import type { Scenario } from '../1024/scenario';

export function analyze(question: string, scenario: Scenario): string {
  const prompt = question.replace(/\s/g, '');
  const has = (file: string) => scenario.resources.some((r) => r.file === file);
  const trading = has('trades.csv') && /거래|송금|골드|trades/.test(prompt);
  const combat = has('combat.csv') && /사냥|전투|자동|combat/.test(prompt);
  const byPerson = /신고자|중복|고유/.test(prompt);
  const target = scenario.accounts.filter(
    (a) => prompt.includes(a.name) || prompt.toUpperCase().includes(a.id),
  );
  const rows = target.length ? target : [...scenario.accounts];
  const value = (a: Scenario['accounts'][number]) =>
    trading ? a.senders : combat ? a.total : byPerson ? a.unique : a.count;
  return rows
    .sort((a, b) => value(b) - value(a))
    .map((a) => {
      const fields = ['신고 ' + a.count + '건', '신고자 ' + a.unique + '명'];
      if (has('combat.csv'))
        fields.push('최근 사냥 ' + a.total + '분(공식 자동 ' + a.auto + '분)');
      if (has('trades.csv'))
        fields.push(
          '가입 7일 이내 송금자 ' + a.senders + '명',
          a.gold.toLocaleString('ko-KR') + ' 골드',
        );
      return a.name + ' · ' + fields.join(' / ');
    })
    .join('\n');
}
