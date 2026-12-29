import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { SKILL_GUIDES, type CoachingQuestion } from '@project-c/contracts';
import { z } from 'zod';
import { exampleGuide, type ExampleContext } from './coaching-examples.js';
import type { FeedbackInput } from './raon-feedback.js';

export type SkillContext = CoachingQuestion & {
  score: number;
  prompts: { id: string; text: string }[];
  evidence: string | null;
};

export type CoachingContext = FeedbackInput | SkillContext | ExampleContext;
const noArguments = z.strictObject({});
const callSchema = z.object({
  id: z.string().min(1).max(256),
  type: z.literal('function'),
  function: z.object({
    name: z.enum(['read_attempt_coaching', 'read_high_score_example']),
    arguments: z.string().max(128),
  }),
});

function coachingTool(input: CoachingContext) {
  if ('kind' in input) {
    return {
      name: 'read_high_score_example',
      description:
        '질문한 역량의 교육용 고득점 풀이 예시, 평가 관점과 확인 방법을 조회한다. 인자는 없다.',
      read: () => exampleGuide(input),
    } as const;
  }
  return {
    name: 'read_attempt_coaching',
    description:
      '현재 응시에서 요청한 역량의 점수, 프롬프트, 평가 근거와 교육용 개선 예시를 읽는다. 인자는 없다.',
    read: () =>
      'skill' in input
        ? { ...input, practiceGuide: SKILL_GUIDES[input.skill] }
        : {
            ...input,
            prompts: input.prompts.map((text, i) => ({
              id: 'P' + (i + 1),
              text,
            })),
            strengthCriterion: SKILL_GUIDES[input.targets.strength].criterion,
            practiceGuide: SKILL_GUIDES[input.targets.improvement],
          },
  } as const;
}

// 요청마다 MCP 연결을 분리한다. 서버가 선택한 읽기 도구 하나만 등록한다.
export async function requestContext(
  input: CoachingContext,
  selectTool: (tools: unknown[], name: string) => Promise<unknown>,
) {
  const tool = coachingTool(input);
  const server = new McpServer({ name: 'sphinx-practice', version: '1.0.0' });
  const client = new Client({ name: 'sphinx-raon', version: '1.0.0' });
  const [local, remote] = InMemoryTransport.createLinkedPair();
  server.registerTool(
    tool.name,
    {
      description: tool.description,
      inputSchema: noArguments,
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    () => ({ content: [{ type: 'text', text: JSON.stringify(tool.read()) }] }),
  );
  try {
    await server.connect(remote);
    await client.connect(local);
    const { tools } = await client.listTools();
    const functions = tools.map(({ name, description, inputSchema }) => ({
      type: 'function',
      function: { name, description, parameters: inputSchema },
    }));
    // 모델이 선택한 도구와 인자를 검사한 뒤 하나만 실행한다.
    const call = callSchema.parse(await selectTool(functions, tool.name));
    if (call.function.name !== tool.name)
      throw new Error('질문과 도구가 일치하지 않습니다.');
    const args = noArguments.parse(JSON.parse(call.function.arguments));
    const result = await client.callTool({
      name: call.function.name,
      arguments: args,
    });
    if (result.isError) throw new Error('MCP 근거 조회 실패');
    const [content] = z
      .array(z.object({ type: z.literal('text'), text: z.string() }))
      .length(1)
      .parse(result.content);
    return [
      { role: 'assistant', content: null, tool_calls: [call] },
      { role: 'tool', tool_call_id: call.id, content: content.text },
    ];
  } finally {
    await Promise.allSettled([client.close(), server.close()]);
  }
}
