import { z } from 'zod';
import {
  correctGoal,
  type Goal,
  goalSchema,
} from '../../app/(site)/home/home-schema';
import { chooseHomeTools } from './home-tool-call';

const TOOLS = [
  {
    type: 'function',
    function: {
      name: 'set_target',
      description:
        '지원자가 준비 중인 기업이나 직무를 직접 밝혔을 때 준비 목표로 정한다. 회사명과 직무 중 말한 값만 쓴다.',
      parameters: z.toJSONSchema(goalSchema),
    },
  },
  {
    type: 'function',
    function: {
      name: 'keep_target',
      description:
        '준비 목표를 바꾸지 않는다. 문제나 공고를 찾는 말, 질문, 부탁에 쓴다.',
      parameters: z.toJSONSchema(z.strictObject({})),
    },
  },
];

const normalize = (text: string): string =>
  text.normalize('NFKC').toLowerCase().replace(/\s/g, '');

/** 준비 중인 기업이나 직무를 밝힌 말이면 그 목표, 아니면 null */
export async function findGoal(
  question: string,
  key: string,
  signal: AbortSignal,
): Promise<Goal | null> {
  const [call] = await chooseHomeTools(key, signal, TOOLS, { question });
  if (call.name !== 'set_target') {
    return null;
  }
  const { company, role } = correctGoal(goalSchema.parse(call.arguments));
  // 모델이 말하지 않은 회사를 지어내는 일이 있었다. 직무만 말했으면 직무만 남긴다.
  return role && company && !normalize(question).includes(normalize(company))
    ? { role }
    : { company, role };
}
