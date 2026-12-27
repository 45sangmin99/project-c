import { desktopRequest, snapshotSchema } from '../../../lib/desktop';
import {
  authorize,
  bindingFor,
  desktopFor,
  readJson,
} from '../../../lib/server/desktop';
import { currentUser } from '../../../lib/server/identity';
import {
  canPost,
  getIdentityConfig,
} from '../../../lib/server/identity-config';

function reply(data: unknown, status = 200): Response {
  return Response.json(data, {
    status,
    headers: { 'Cache-Control': 'private, no-store' },
  });
}

export async function GET(): Promise<Response> {
  try {
    const user = await currentUser();
    return reply(desktopFor(user?.id ?? null));
  } catch {
    return reply({}, 503);
  }
}

export async function POST(request: Request): Promise<Response> {
  const config = getIdentityConfig();
  if (!config || !canPost(request.headers, config.origin))
    return reply({}, 403);
  if (request.headers.get('content-type')?.split(';')[0] !== 'application/json')
    return reply({}, 415);
  try {
    const user = await currentUser();
    if (!user) return reply({}, 401);
    const binding = bindingFor(user.id);
    if (!binding) return reply({}, 403);
    const parsed = desktopRequest.safeParse(
      await readJson(request.body).catch(() => null),
    );
    if (!parsed.success) return reply({}, 400);
    const input = parsed.data;
    if (input.owner !== user.id) return reply({}, 403);
    const { ticket, body } = authorize(binding, input);
    if (input.action === 'terminal') {
      if (!binding.providers.includes(input.provider)) return reply({}, 403);
      return reply({
        url: binding.origin.replace(/^https:/, 'wss:') + '/terminal',
        ticket,
      });
    }
    const response = await fetch(binding.origin + '/files', {
      method: 'POST',
      redirect: 'error',
      cache: 'no-store',
      headers: {
        Origin: config.origin,
        Authorization: 'Bearer ' + ticket,
        'Content-Type': 'application/json',
      },
      body,
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) return reply({}, response.status === 409 ? 409 : 502);
    if (input.action !== 'read') return reply({});
    return reply(snapshotSchema.parse(await readJson(response.body)));
  } catch {
    return reply({}, 503);
  }
}
