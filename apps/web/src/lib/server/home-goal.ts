import { z } from 'zod';
import { type Goal, goalSchema } from '../../app/(site)/home/home-schema';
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

/** 준비 중인 기업이나 직무를 밝힌 말이면 그 목표, 아니면 null */
export async function findGoal(
  question: string,
  key: string,
  signal: AbortSignal,
): Promise<Goal | null> {
  const [call] = await chooseHomeTools(key, signal, TOOLS, { question });
  return call.name === 'set_target' ? goalSchema.parse(call.arguments) : null;
}
