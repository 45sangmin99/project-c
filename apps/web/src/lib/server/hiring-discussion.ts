import { z } from 'zod';
import { completeRaon } from './local-raon';

type Discussion = {
  question: string;
  history: { question: string; answer: string }[];
};
const label = z.string().trim().min(1).max(120);
const facts = z.object({
  requirements: z
    .array(
      z.object({
        name: label,
        compare: z.enum(['present', 'gte', 'gt', 'lte', 'lt', 'eq']),
        target: z.number(),
        unit: z.string().max(12),
      }),
    )
    .min(1)
    .max(10),
  people: z
    .array(
      z.object({
        name: label,
        observations: z
          .array(
            z.object({
              fact: label,
              status: z.enum(['present', 'absent', 'unknown']),
              value: z.number(),
            }),
          )
          .min(1)
          .max(10),
      }),
    )
    .min(1)
    .max(30),
});
const format = {
  name: 'requirements_comparison',
  schema: z.toJSONSchema(facts),
};

// 대화에 명시한 요건만 대조한다. 실제 공고나 전형 변경과 연결되지 않는다.
export function compareFacts(value: unknown, source: string) {
  const { requirements, people } = facts.parse(value);
  if (new Set(people.map((p) => p.name)).size !== people.length)
    throw Error('Duplicate label');
  return people
    .map(({ name, observations }) => {
      if (!source.includes(name) || observations.length !== requirements.length)
        throw Error('Incomplete comparison');
      const results = requirements.map(({ compare, target }, i) => {
        const { status, value } = observations[i];
        if (status === 'unknown') return null;
        if (status === 'absent') return false;
        switch (compare) {
          case 'present':
            return true;
          case 'gte':
            return value >= target;
          case 'gt':
            return value > target;
          case 'lte':
            return value <= target;
          case 'lt':
            return value < target;
          case 'eq':
            return value === target;
        }
      });
      const status = results.includes(false)
        ? '필수 미달'
        : results.includes(null)
          ? '확인 필요'
          : '필수 충족';
      return (
        name +
        ' · ' +
        status +
        ' — ' +
        observations
          .map(
            ({ fact }, i) =>
              fact +
              (results[i] === false
                ? ' (미달)'
                : results[i] === null
                  ? ' (미확인)'
                  : ''),
          )
          .join(', ')
      );
    })
    .join('\n');
}

export async function discuss(
  data: Discussion,
  key: string,
  signal: AbortSignal,
) {
  const question = data.question.replace(/\s/g, '');
  if (
    !data.history.length &&
    /필수|통과조건|충족여부/.test(question) &&
    /각각|각지원자|한줄씩|나누고|분류해/.test(question) &&
    !/작성|초안|면접질문|채점기준/.test(question)
  ) {
    const response = await completeRaon({
      key,
      signal,
      deliberate: true,
      jsonSchema: format,
      maxTokens: 5200,
      maxLength: 12000,
      messages: [
        {
          role: 'system',
          content: [
            '대화에서 사람이 명시한 필수 요건과 각 대상의 사실만 구조화한다. 우대 사항은 제외한다. 통과·충족 여부는 별도 계산하므로 쓰지 않는다.',
            'requirements에는 각 요건의 이름, compare(이상 gte, 초과 gt, 이하 lte, 미만 lt, 동일 eq, 경험 유무 present), 단위 unit과 하한 또는 상한 target을 기록한다. 경력 기간은 1년을 12개월로 환산한 개월 단위다. 경험 유무만 보는 경우 target은 0, unit은 빈 문자열이다.',
            'people에는 제시한 사람 모두의 이름을 원문 그대로 쓰고 observations 배열에 필수 요건과 같은 순서, 같은 개수의 사실을 입력한다. fact는 항목과 실제 경험이나 기간을 짧게 적은 한국어 명사구다. 판단과 결론을 포함하지 않는다.',
            '기간이나 수치가 있으면 기준에 미달해도 status는 present이며 value에는 해당 사람의 실제 환산 수치를 쓴다. 경험 유무는 확인된 경우 present, 명시적으로 없거나 요건에 해당하지 않는 경험만 있는 경우 absent, 언급하지 않았다면 unknown이다. 수치가 없는 경우 value는 0이다.',
          ].join('\n'),
        },
        { role: 'user', content: data.question },
      ],
    });
    return compareFacts(JSON.parse(response), data.question);
  }
  const answer = await completeRaon({
    key,
    signal,
    deliberate: true,
    maxTokens: 4600,
    maxLength: 6000,
    messages: [
      {
        role: 'system',
        content: [
          '채용 담당자가 대화에서 제시한 자료만 다룬다. 실제 공고를 조회하거나 채용 처리를 할 수 없다. 제공된 사실에 한해 사용자가 지정한 요건의 충족 여부를 대조하고, 근거가 없는 사실과 명시적으로 부정한 사실은 구분한다.',
          '필수 조건은 모두 충족해야 하며 우대 조건을 필수 조건으로 바꾸지 않는다. 가정과 확정된 조건을 분리한다. 사용자 정정은 해당 사실에만 누적 반영하고 나머지 정보는 유지한다. 경력은 1년을 12개월로 환산해 합산하고 다른 직무에만 쓴 기간을 제외한다. 이상은 경계 포함, 초과는 경계 제외다.',
          '면접 질문을 만들 때는 기술적 상황에 대한 판단과 검증 방법을 묻고, 배점은 실제 답변에서 관찰할 수 있는 구체적인 행동으로 나눈다. 점수 구간이 겹치지 않게 한다. 서류 자격 조건이나 경력 기간을 면접의 채점 기준으로 반복하지 않는다.',
          '사용자 원문으로 다시 계산하고 한국어로 요청한 형식, 길이와 대상에만 답한다. 요청하지 않은 요약이나 부연설명을 붙이지 않는다. 이름을 첫 줄에 적으라고 하면 모든 대상 이름을 쉼표로 구분해 한 줄로 쓴다. 외부 작업을 수행했다고 주장하지 않는다.',
        ].join('\n'),
      },
      ...data.history.flatMap((t) => [
        { role: 'user', content: t.question },
        { role: 'assistant', content: t.answer },
      ]),
      { role: 'user', content: data.question },
    ],
  });
  return answer;
}
