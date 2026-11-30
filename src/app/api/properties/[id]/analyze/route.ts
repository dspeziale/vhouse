import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { analyzePropertyOpportunity } from '@/lib/ai/opportunity';

export async function POST(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requireAuth();
    const { id } = await context.params;
    const analysis = await analyzePropertyOpportunity(id);
    return NextResponse.json({ analysis });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    return NextResponse.json({ error: 'Errore analisi AI' }, { status: 500 });
  }
}
