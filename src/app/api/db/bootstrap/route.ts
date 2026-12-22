import { NextResponse } from 'next/server';
import { dbGetAllUnifiedData } from '@/lib/database';
import { ensureDatabaseSeeded } from '@/lib/seedDatabase';
import { failure } from '@/lib/server/guard';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    await ensureDatabaseSeeded();
    const data = await dbGetAllUnifiedData();
    return NextResponse.json(data);
  } catch (err: unknown) {
    return failure('Failed to load database state', err);
  }
}
