'use client';

import type { ReactNode } from 'react';
import { Briefcase, Building, Handshake, Home, Megaphone, TrendingUp, UserRound, X, type LucideIcon } from 'lucide-react';

/* Elementi condivisi delle pagine CRM e contatti (stesso linguaggio visivo di ricerca e dashboard). */

export const CATEGORY_META: Record<string, { label: string; plural: string; icon: LucideIcon; tone: string; avatar: string }> = {
  PROPRIETARIO: { label: 'Proprietario', plural: 'Proprietari', icon: Home, tone: 'bg-teal-50 text-teal-800', avatar: 'bg-teal-600' },
  POTENZIALE_VENDITORE: {
    label: 'Potenziale venditore',
    plural: 'Potenziali venditori',
    icon: Briefcase,
    tone: 'bg-sky-50 text-sky-800',
    avatar: 'bg-sky-600',
  },
  ACQUIRENTE: { label: 'Acquirente', plural: 'Acquirenti', icon: UserRound, tone: 'bg-indigo-50 text-indigo-800', avatar: 'bg-indigo-600' },
  INVESTITORE: { label: 'Investitore', plural: 'Investitori', icon: TrendingUp, tone: 'bg-violet-50 text-violet-800', avatar: 'bg-violet-600' },
  COLLABORATORE: { label: 'Collaboratore', plural: 'Collaboratori', icon: Handshake, tone: 'bg-amber-50 text-amber-800', avatar: 'bg-amber-600' },
  AGENZIA: { label: 'Agenzia', plural: 'Agenzie', icon: Building, tone: 'bg-slate-100 text-slate-700', avatar: 'bg-slate-700' },
  SEGNALATORE: { label: 'Segnalatore', plural: 'Segnalatori', icon: Megaphone, tone: 'bg-rose-50 text-rose-800', avatar: 'bg-rose-600' },
};

export const CATEGORY_ORDER = ['PROPRIETARIO', 'POTENZIALE_VENDITORE', 'ACQUIRENTE', 'INVESTITORE', 'SEGNALATORE', 'COLLABORATORE', 'AGENZIA'];

export function categoryMeta(category: string) {
  return CATEGORY_META[category] || { label: category, plural: category, icon: UserRound, tone: 'bg-slate-100 text-slate-700', avatar: 'bg-slate-500' };
}

export function Avatar({ firstName, lastName, category, size = 'md' }: { firstName: string; lastName: string; category: string; size?: 'sm' | 'md' | 'lg' }) {
  const initials = `${firstName.trim()[0] || ''}${lastName.trim()[0] || ''}`.toUpperCase() || '?';
  const dims = size === 'lg' ? 'h-16 w-16 text-xl rounded-2xl' : size === 'sm' ? 'h-8 w-8 text-[11px] rounded-lg' : 'h-11 w-11 text-sm rounded-xl';
  return <span className={`grid shrink-0 place-items-center font-extrabold text-white ${dims} ${categoryMeta(category).avatar}`}>{initials}</span>;
}

export function CategoryBadge({ category, dark = false }: { category: string; dark?: boolean }) {
  const m = categoryMeta(category);
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
        dark ? 'bg-white/10 text-slate-100' : m.tone
      }`}
    >
      <m.icon className="h-3 w-3" />
      {m.label}
    </span>
  );
}

/** Numero di telefono per i link tel: e WhatsApp (solo cifre, prefisso italiano se manca). */
export function phoneDigits(phone: string): string {
  let d = phone.replace(/[^\d+]/g, '');
  if (d.startsWith('00')) d = '+' + d.slice(2);
  if (!d.startsWith('+')) d = '+39' + d;
  return d;
}

/** Testata scura, come in ricerca e dashboard. */
export function PageHero({
  eyebrow,
  title,
  subtitle,
  actions,
  children,
}: {
  eyebrow?: string;
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <section className="vh-hero dark-island relative overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-br from-[#0f2240] via-[#0a1830] to-[#07101f] p-5 shadow-[0_24px_60px_-30px_rgba(0,0,0,0.8)] sm:p-6">
      <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-teal-400/20 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-32 left-1/3 h-64 w-64 rounded-full bg-amber-300/10 blur-3xl" />
      <div className="gold-line pointer-events-none absolute inset-x-10 top-0 h-px opacity-70" />
      <div className="relative">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0">
            {eyebrow && <p className="text-[11px] font-bold uppercase tracking-[0.24em] text-gold">{eyebrow}</p>}
            <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-white sm:text-[28px]">{title}</h1>
            {subtitle && <p className="mt-1 text-sm text-slate-300">{subtitle}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
        {children && <div className="mt-5">{children}</div>}
      </div>
    </section>
  );
}

export const heroPrimaryBtn =
  'inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-teal-400 to-teal-500 px-3.5 py-2.5 text-xs font-bold text-[#04121f] shadow-[0_8px_24px_-10px_rgba(19,214,193,0.7)] hover:brightness-110 active:translate-y-px transition';
export const heroGhostBtn =
  'inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2.5 text-xs font-bold text-white hover:bg-white/10 transition';

/** Riquadro con titolo e icona, come nella scheda immobile. */
export function Panel({
  title,
  icon: Icon,
  action,
  children,
  className = '',
}: {
  title: string;
  icon: LucideIcon;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`glass rounded-2xl border border-slate-200 bg-white p-5 shadow-xs ${className}`}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-extrabold text-[#0B192C]">
          <span className="grid h-7 w-7 place-items-center rounded-lg bg-teal-50 text-teal-700">
            <Icon className="h-3.5 w-3.5" />
          </span>
          {title}
        </h3>
        {action}
      </div>
      {children}
    </section>
  );
}

export const inputCls =
  'w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-[#0B192C] placeholder:text-slate-400 focus:border-teal-600 focus:bg-white focus:outline-none';

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-bold text-slate-700">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[11px] text-slate-500">{hint}</span>}
    </label>
  );
}

/** Finestra di inserimento: a schermo intero su mobile, centrata su desktop. */
export function Modal({
  title,
  subtitle,
  onClose,
  children,
  footer,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  footer: ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 sm:items-center sm:p-4" onClick={onClose}>
      <div
        className="flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:max-w-lg sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div>
            <h3 className="text-base font-extrabold text-[#0B192C]">{title}</h3>
            {subtitle && <p className="text-xs text-slate-500">{subtitle}</p>}
          </div>
          <button onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100" title="Chiudi">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
        <div className="flex justify-end gap-2 border-t border-slate-100 px-5 py-3">{footer}</div>
      </div>
    </div>
  );
}

export const primaryBtn = 'rounded-xl bg-teal-500 px-4 py-2.5 text-xs font-bold text-[#04121f] hover:bg-teal-400 active:translate-y-px disabled:opacity-50 transition';
export const secondaryBtn = 'rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 transition';

export const eur = (n: number) => `€${n.toLocaleString('it-IT')}`;

/** Giorni trascorsi da una data (0 se manca il riferimento temporale). */
export function daysSince(date: string | Date, now: number): number {
  if (!now) return 0;
  return Math.max(0, Math.floor((now - new Date(date).getTime()) / 86400000));
}

/** Badge della classe A–D con colore per urgenza. */
export const RATING_TONE: Record<string, string> = {
  A: 'bg-rose-600 text-white',
  B: 'bg-amber-500 text-white',
  C: 'bg-sky-600 text-white',
  D: 'bg-slate-500 text-white',
};

export function RatingBadge({ rating, size = 'sm' }: { rating?: string | null; size?: 'sm' | 'md' }) {
  if (!rating) return null;
  const dims = size === 'md' ? 'h-7 w-7 text-sm' : 'h-5 w-5 text-[11px]';
  return (
    <span className={`inline-grid shrink-0 place-items-center rounded-md font-extrabold ${dims} ${RATING_TONE[rating] || 'bg-slate-400 text-white'}`} title={`Classe ${rating}`}>
      {rating}
    </span>
  );
}

/** "Richiamare oggi", "in ritardo di 3 giorni", "tra 5 giorni". */
export function recallLabel(next: string | null | undefined, now: number): { text: string; tone: string } | null {
  if (!next || !now) return null;
  const startToday = new Date(now);
  startToday.setHours(0, 0, 0, 0);
  const d = new Date(next);
  d.setHours(0, 0, 0, 0);
  const diff = Math.round((d.getTime() - startToday.getTime()) / 86400000);
  if (diff < 0) return { text: `richiamo in ritardo di ${-diff} ${diff === -1 ? 'giorno' : 'giorni'}`, tone: 'bg-rose-50 text-rose-700' };
  if (diff === 0) return { text: 'da richiamare oggi', tone: 'bg-amber-50 text-amber-800' };
  return { text: `richiamo tra ${diff} ${diff === 1 ? 'giorno' : 'giorni'}`, tone: 'bg-slate-100 text-slate-600' };
}
