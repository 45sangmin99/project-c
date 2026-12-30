import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import {
  homeRowSchema,
  type Surface,
  surfaceSchema,
} from '../../app/(site)/home/home-schema';
import { registerSources, type Context } from './home-sources';

const rowsSchema = z.object({ rows: z.array(homeRowSchema) });

/** 내 홈에 보여 줄 공고와 문제 */
export async function readHome(
  context: Context,
  signal: AbortSignal,
): Promise<Surface> {
  const client = new Client({ name: 'sphinx-home', version: '2.0.0' });
  const server = new McpServer({ name: 'sphinx-practice', version: '2.0.0' });
  const [local, remote] = InMemoryTransport.createLinkedPair();
  async function read(source: 'jobs' | 'problems') {
    const result = await client.callTool(
      { name: 'read_records', arguments: { source } },
      undefined,
      { signal },
    );
    if (result.isError) throw new Error('홈 도구 실행 실패');
    return rowsSchema.parse(result.structuredContent).rows;
  }
  try {
    registerSources(server, context);
    await server.connect(remote);
    await client.connect(local);
    const [jobs, problems] = await Promise.all([
      read('jobs'),
      read('problems'),
    ]);
    return surfaceSchema.parse({ today: context.today, jobs, problems });
  } finally {
    await Promise.allSettled([client.close(), server.close()]);
  }
}
