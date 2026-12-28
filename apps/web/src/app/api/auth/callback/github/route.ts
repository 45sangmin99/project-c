import type { NextRequest, NextResponse } from 'next/server';
import { callback } from '@/lib/server/identity-routes';

export async function GET(request: NextRequest): Promise<NextResponse> {
  return callback(request, 'github');
}
