import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import {
  goalSchema,
  changeSchema,
  desktopSchema,
  homeRowSchema,
  placementSchema,
  programSchema,
  windowInfoSchema,
  workspaceResponseSchema,
  type WindowChange,
} from '../../app/(site)/home/home-schema';
import { generateProgram } from './home-code';
import { registerSources, type Context } from './home-sources';
import { chooseHomeTools } from './home-tool-call';

const question = z.string().trim().min(1).max(1000);
export const homeRequestSchema = z.union([
  z.strictObject({ action: z.literal('home') }),
  z.strictObject({
    question,
    desktop: desktopSchema,
    windows: z.array(windowInfoSchema).max(6),
    history: z.array(question).max(4).default([]),
    previous: programSchema.optional(),
  }),
]);
type Input = z.infer<typeof homeRequestSchema>;
const rowsSchema = z.object({ rows: z.array(homeRowSchema) });
const layoutSchema = z.strictObject({
  changes: z.array(changeSchema).min(1).max(6),
});
const authored = z.strictObject({
  title: z.string().trim().min(1).max(60),
  program: programSchema,
  change: changeSchema,
});
const authorInput = placementSchema.extend({
  title: authored.shape.title,
  edit: z.boolean().optional(),
});
export async function runHomeMcp(
  input: Input,
  context: Context,
  signal: AbortSignal,
  key?: string,
): Promise<z.infer<typeof workspaceResponseSchema>> {
  const client = new Client({ name: 'sphinx-home', version: '2.0.0' });
  const server = new McpServer({ name: 'sphinx-practice', version: '2.0.0' });
  const [local, remote] = InMemoryTransport.createLinkedPair();
  try {
    registerSources(server, context);
    server.registerTool(
      'set_target',
      {
        description:
          '지원자가 준비 중인 기업 또는 직무를 직접 밝힐 때만 홈 목표로 지정한다. 회사명과 직무 중 알려준 값만 쓴다.',
        inputSchema: goalSchema,
      },
      async (goal) => ({
        structuredContent: goal,
        content: [{ type: 'text', text: '준비 목표 확인' }],
      }),
    );
    server.registerTool(
      'arrange_windows',
      {
        description:
          '열기, 닫기, 이동, 크기 변경, 앞으로 가져오기. 한 번에 여러 창을 조작한다.',
        inputSchema: layoutSchema,
        outputSchema: layoutSchema,
        annotations: { openWorldHint: false },
      },
      async ({ changes }) => ({
        structuredContent: { changes },
        content: [{ type: 'text', text: '창 배치 명령 확인' }],
      }),
    );
    server.registerTool(
      'author_interface',
      {
        description:
          '기본 창에 없는 맞춤 도구나 시각화를 생성한다. title은 짧은 한국어 제목. 기존 생성 창 내용을 편집할 때만 edit=true.',
        inputSchema: authorInput,
        outputSchema: authored,
      },
      async ({ title, edit, ...placement }) => {
        if (!key || 'action' in input)
          throw new Error('라온 연결 설정을 확인하세요.');
        const program = await generateProgram(key, signal, {
          question: input.question,
          history: edit ? input.history : undefined,
          previous: edit ? input.previous : undefined,
          format: 'function render(data,state){...}',
        });
        return {
          structuredContent: authored.parse({
            title,
            program,
            change: {
              target: 'custom',
              action: edit ? 'update' : 'open',
              ...placement,
            },
          }),
          content: [{ type: 'text', text: '맞춤 창 작성 완료' }],
        };
      },
    );
    await server.connect(remote);
    await client.connect(local);
    async function call(name: string, args: Record<string, unknown>) {
      const result = await client.callTool(
        { name, arguments: args },
        undefined,
        { signal },
      );
      if (result.isError) throw new Error('홈 도구 실행 실패');
      return result.structuredContent;
    }
    const changes: WindowChange[] = [];
    let goal: z.infer<typeof goalSchema> | undefined;
    let program = '';
    let title: string | undefined;
    if ('question' in input) {
      if (!key) throw new Error('라온 연결 설정을 확인하세요.');
      const { tools } = await client.listTools();
      const choices = tools
        .filter(
          (tool) =>
            tool.name === 'arrange_windows' ||
            tool.name === 'author_interface' ||
            tool.name === 'set_target',
        )
        .map(({ name, description, inputSchema }) => ({
          type: 'function',
          function: { name, description, parameters: inputSchema },
        }));
      const task = {
        today: context.today,
        desktop: input.desktop,
        windows: input.windows,
        question: input.question,
      };
      // 사용자 화면은 모든 도구의 검증이 끝난 뒤 한 번만 변경한다.
      const plan = async () => {
        const selected = await chooseHomeTools(key, signal, choices, task);
        for (const tool of selected) {
          const schema =
            tool.name === 'arrange_windows'
              ? layoutSchema
              : tool.name === 'set_target'
                ? goalSchema
                : authorInput;
          schema.parse(tool.arguments);
        }
        return selected;
      };
      const calls = await plan().catch(() => {
        signal.throwIfAborted();
        return plan();
      });
      for (const tool of calls) {
        if (tool.name === 'set_target') {
          goal = goalSchema.parse(await call(tool.name, tool.arguments));
          continue;
        }
        if (tool.name === 'author_interface') {
          if (program)
            throw new Error('한 번에 하나의 맞춤 창만 만들 수 있어요.');
          const result = authored.parse(await call(tool.name, tool.arguments));
          program = result.program;
          title = result.title;
          changes.push(result.change);
        } else {
          const result = layoutSchema.parse(
            await call(tool.name, tool.arguments),
          );
          changes.push(...result.changes);
        }
      }
    }
    const [jobs, problems] = await Promise.all([
      call('read_records', { source: 'jobs' }),
      call('read_records', { source: 'problems' }),
    ]);
    return workspaceResponseSchema.parse({
      today: context.today,
      jobs: rowsSchema.parse(jobs).rows,
      problems: rowsSchema.parse(problems).rows,
      program,
      goal,
      title,
      changes,
    });
  } finally {
    await Promise.allSettled([client.close(), server.close()]);
  }
}
