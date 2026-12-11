import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';
import { logAudit } from '@/lib/audit';
import { emailLayout, escapeHtml, explainEmailError, isEmailConfigured, sendEmail } from '@/lib/email/mailer';

import { plainTitle } from '@/lib/auction-title';
const EMAIL_RE = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]{2,}$/;
const eur = (n: number) => n.toLocaleString('it-IT', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });

/**
 * Invia la scheda di un immobile a uno o più indirizzi email (al massimo 5), con una nota facoltativa.
 * L'email contiene i dati principali, le prime foto e il link all'annuncio originale
 * (il destinatario può non avere accesso a vHouse). GET dice se l'invio è configurato.
 */
export async function GET() {
  try {
    await requireAuth();
    return NextResponse.json({ configured: isEmailConfigured() });
  } catch {
    return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
  }
}

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireAuth();
    const { id } = await context.params;
    const body = (await req.json().catch(() => ({}))) as { to?: string; note?: string };
    const to = String(body.to || '')
      .split(/[,;\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (!to.length || to.length > 5 || !to.every((e) => EMAIL_RE.test(e)))
      return NextResponse.json({ error: 'Indica da 1 a 5 indirizzi email validi, separati da virgola.' }, { status: 400 });
    const note = String(body.note || '').slice(0, 2000).trim();

    const p = await prisma.property.findUnique({
      where: { id },
      include: { listings: { where: { isActive: true, originalUrl: { not: null } }, select: { originalUrl: true }, take: 3 } },
    });
    if (!p) return NextResponse.json({ error: 'Immobile non trovato' }, { status: 404 });
    const sender = await prisma.user.findUnique({ where: { id: session.userId }, select: { name: true, email: true } });

    const place = [p.address, p.quartiere, p.comune].filter(Boolean).join(', ');
    const facts = [
      `<b>${eur(p.price)}</b>${p.contractType === 'AFFITTO' ? ' al mese' : ''}`,
      p.surfaceSqm ? `${p.surfaceSqm} m²` : null,
      p.pricePerSqm && p.contractType !== 'AFFITTO' ? `${p.pricePerSqm.toLocaleString('it-IT')} €/m²` : null,
      p.rooms ? `${p.rooms} locali` : null,
      p.bathrooms ? `${p.bathrooms} bagni` : null,
      p.floor ? `piano ${escapeHtml(p.floor)}` : null,
    ].filter(Boolean);
    const photos = p.images
      .filter((u) => /^https?:\/\//.test(u))
      .slice(0, 3)
      .map((u) => `<img src="${escapeHtml(u)}" alt="" width="170" style="width:170px;height:120px;object-fit:cover;border-radius:8px;margin:0 6px 6px 0">`)
      .join('');
    const desc = p.description ? escapeHtml(p.description.slice(0, 700)) + (p.description.length > 700 ? '…' : '') : '';
    const links = p.listings
      .map((l) => l.originalUrl!)
      .map((u) => `<a href="${escapeHtml(u)}" style="color:#0d9488">${escapeHtml(new URL(u).hostname.replace(/^www\./, ''))}</a>`)
      .join(' · ');
    const html = emailLayout({
      title: plainTitle(p.title),
      intro: note || undefined,
      bodyHtml: [
        place ? `<div style="color:#64748b">${escapeHtml(place)}</div>` : '',
        `<div style="margin:8px 0">${facts.join(' · ')}</div>`,
        photos ? `<div style="margin:8px 0">${photos}</div>` : '',
        desc ? `<div style="margin:8px 0;white-space:pre-line">${desc}</div>` : '',
        links ? `<div style="margin-top:8px">Annuncio originale: ${links}</div>` : '',
      ].join(''),
      button: p.listings[0]?.originalUrl ? { text: 'Apri l’annuncio', url: p.listings[0].originalUrl } : undefined,
      footer: `Inviata da ${sender?.name || 'vHouse'} tramite vHouse.`,
    });
    await sendEmail({ to: to.join(', '), subject: `Immobile: ${plainTitle(p.title)}`.slice(0, 180), html, replyTo: sender?.email || undefined });
    await logAudit({ userId: session.userId, action: 'PROPERTY_EMAIL_SENT', entityType: 'Property', entityId: p.id, details: { to } }).catch(() => {});
    return NextResponse.json({ ok: true, sent: to.length });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    console.error('[properties/send]', err);
    return NextResponse.json({ error: explainEmailError(err) }, { status: 500 });
  }
}
