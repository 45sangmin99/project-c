import type { NextRequest, NextResponse } from 'next/server';
import { login } from '@/lib/server/identity-routes';

export async function POST(request: NextRequest): Promise<NextResponse> {
  return login(request, 'google');
}
