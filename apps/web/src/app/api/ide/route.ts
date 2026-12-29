import { ideInput } from '@project-c/contracts';
import { codeWithRaon } from '@project-c/contracts/raon';
import { serveLocalRaon } from '@/lib/server/local-raon';
export function POST(request: Request) {
  return serveLocalRaon(request, {
    schema: ideInput,
    enableBuild: false,
    timeoutMs: 60000,
    async authorizeRemote() {
      const { canPost, getIdentityConfig } =
        await import('@/lib/server/identity-config');
      const config = getIdentityConfig();
      if (!config || !canPost(request.headers, config.origin)) return false;
      const { currentUser } = await import('@/lib/server/identity');
      return !!(await currentUser());
    },
    run: codeWithRaon,
  });
}
