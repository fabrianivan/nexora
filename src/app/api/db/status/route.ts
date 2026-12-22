import { NextResponse } from 'next/server';
import { getDatabaseStatus } from '@/lib/database';
import { failure } from '@/lib/server/guard';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const status = await getDatabaseStatus();
    return NextResponse.json(status);
  } catch (err: unknown) {
    return failure('Database status check failed', err);
  }
}
