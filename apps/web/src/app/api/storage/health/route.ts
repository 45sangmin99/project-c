import { checkPlaygroundStorage } from '../../../../lib/server/identity-storage';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export function GET(): Response {
  const headers = { 'Cache-Control': 'no-store' };
  try {
    if (checkPlaygroundStorage()) {
      return new Response('ok', { headers });
    }
    return new Response(null, { status: 404, headers });
  } catch {
    return new Response(null, { status: 503, headers });
  }
}
