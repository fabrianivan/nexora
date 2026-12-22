import { NextResponse } from 'next/server';
import { initDatabase, dbGetAllUnifiedData } from '@/lib/database';
import { ensureDatabaseSeeded } from '@/lib/seedDatabase';
import { crossSiteResponse, failure, isCrossSiteRequest } from '@/lib/server/guard';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  if (isCrossSiteRequest(request)) return crossSiteResponse();
  try {
    await initDatabase(true);
    await ensureDatabaseSeeded();
    const data = await dbGetAllUnifiedData();
    return NextResponse.json({
      success: true,
      message: 'Database successfully reset to official compliant state.',
      data,
    });
  } catch (err: unknown) {
    return failure('Database reset failed', err);
  }
}
