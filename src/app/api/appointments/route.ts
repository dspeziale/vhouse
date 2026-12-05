import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';

export async function GET() {
  try {
    await requireAuth();
    const [appointments, tasks] = await Promise.all([
      prisma.appointment.findMany({
        include: {
          contact: { select: { id: true, firstName: true, lastName: true, phone: true } },
          property: { select: { id: true, title: true, quartiere: true } },
        },
        orderBy: { startsAt: 'asc' },
      }),
      prisma.task.findMany({
        include: {
          contact: { select: { id: true, firstName: true, lastName: true } },
        },
        orderBy: [{ isCompleted: 'asc' }, { dueDate: 'asc' }],
      }),
    ]);

    return NextResponse.json({ appointments, tasks });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    if (msg === 'FORBIDDEN') return NextResponse.json({ error: 'Permessi insufficienti' }, { status: 403 });
    return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const session = await requireAuth(['ADMIN', 'AGENT']);
    const body = await req.json();

    if (body.kind === 'TASK') {
      const task = await prisma.task.create({
        data: {
          title: body.title,
          description: body.description || null,
          dueDate: body.dueDate ? new Date(body.dueDate) : null,
          priority: body.priority || 'MEDIA',
          contactId: body.contactId || null,
          userId: session.userId,
        },
      });
      return NextResponse.json({ task }, { status: 201 });
    }

    const appointment = await prisma.appointment.create({
      data: {
        title: body.title,
        type: body.type || 'VISITA_IMMOBILE',
        startsAt: new Date(body.startsAt),
        location: body.location || null,
        notes: body.notes || null,
        contactId: body.contactId || null,
        propertyId: body.propertyId || null,
        userId: session.userId,
      },
    });

    return NextResponse.json({ appointment }, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    if (msg === 'FORBIDDEN') return NextResponse.json({ error: 'Permessi insufficienti' }, { status: 403 });
    return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  try {
    await requireAuth(['ADMIN', 'AGENT']);
    const body = await req.json();
    if (body.kind === 'TASK' && body.id) {
      const task = await prisma.task.update({
        where: { id: body.id },
        data: { isCompleted: Boolean(body.isCompleted) },
      });
      return NextResponse.json({ task });
    }
    if (body.id && body.status) {
      const appointment = await prisma.appointment.update({
        where: { id: body.id },
        data: { status: body.status },
      });
      return NextResponse.json({ appointment });
    }
    return NextResponse.json({ error: 'Richiesta non valida' }, { status: 400 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'UNAUTHORIZED') return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
    if (msg === 'FORBIDDEN') return NextResponse.json({ error: 'Permessi insufficienti' }, { status: 403 });
    return NextResponse.json({ error: 'Errore interno' }, { status: 500 });
  }
}
