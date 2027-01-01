import { loadHiringBoard } from '../../../../lib/server/hiring-board';
import { hiringMcp, hiringRequest } from '../../../../lib/server/hiring-mcp';
import {
  canPost,
  getIdentityConfig,
} from '../../../../lib/server/identity-config';
import { serveLocalRaon } from '../../../../lib/server/local-raon';

export async function POST(request: Request) {
  const site = request.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin')
    return new Response(null, { status: 403 });
  let forbidden = false;
  const response = await serveLocalRaon(request, {
    schema: hiringRequest,
    enableBuild: process.env.B2B_LOCAL_MODEL === '1',
    timeoutMs: 75000,
    // 최대 5천 건의 UUID 목록 세 개와 대화 문맥.
    maxRequestBytes: 640 * 1024,
    async authorizeRemote() {
      const config = getIdentityConfig();
      return (
        process.env.NODE_ENV === 'production' &&
        process.env.B2B_COMPANY_RAON === '1' &&
        !!config &&
        canPost(request.headers, config.origin)
      );
    },
    async run(input, key, signal) {
      const board = await loadHiringBoard(input.org, input.jobId, signal);
      if (!board) {
        forbidden = true;
        return null;
      }
      return hiringMcp(input, board, key, signal);
    },
  });
  return forbidden ? new Response(null, { status: 403 }) : response;
}
