import type { NotificationType } from '@prisma/client';
import { prisma } from '@/lib/prisma';

/** Notifica ad amministratori e agenti attivi, escluso chi ha fatto l'azione. Non blocca mai l'operazione. */
export async function notifyTeam(n: { type: NotificationType; title: string; message: string; linkUrl?: string; exceptUserId?: string }): Promise<number> {
  try {
    const users = await prisma.user.findMany({
      where: { isActive: true, role: { in: ['ADMIN', 'AGENT'] }, ...(n.exceptUserId ? { id: { not: n.exceptUserId } } : {}) },
      select: { id: true },
    });
    if (!users.length) return 0;
    await prisma.notification.createMany({
      data: users.map((u) => ({ userId: u.id, type: n.type, title: n.title, message: n.message, linkUrl: n.linkUrl })),
    });
    return users.length;
  } catch (err) {
    console.error('[Notifiche] invio al team non riuscito:', err);
    return 0;
  }
}
