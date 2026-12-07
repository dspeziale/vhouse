'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import Link from 'next/link';
import AppShell from '@/components/AppShell';
import Pager, { usePaged } from '@/components/Pager';
import { Field, Modal, PageHero, Panel, heroPrimaryBtn, inputCls, primaryBtn, secondaryBtn } from '@/components/crm/ui';
import {
  Ban,
  Calendar,
  CalendarCheck,
  Check,
  CheckCircle2,
  Circle,
  ClipboardList,
  Clock,
  FileSignature,
  Home,
  ListTodo,
  MapPin,
  Phone,
  Plus,
  Scale,
  User,
  type LucideIcon,
} from 'lucide-react';

interface Appointment {
  id: string;
  title: string;
  type: string;
  startsAt: string;
  location: string | null;
  status: string;
  contact: { id?: string; firstName: string; lastName: string } | null;
}

interface TaskItem {
  id: string;
  title: string;
  priority: string;
  isCompleted: boolean;
  dueDate: string | null;
}

interface ContactOption {
  id: string;
  firstName: string;
  lastName: string;
}

const TYPES: { value: string; label: string; icon: LucideIcon; tone: string }[] = [
  { value: 'VISITA_IMMOBILE', label: 'Visita', icon: Home, tone: 'bg-teal-600' },
  { value: 'VALUTAZIONE', label: 'Valutazione', icon: Scale, tone: 'bg-sky-600' },
  { value: 'ACQUISIZIONE', label: 'Acquisizione', icon: FileSignature, tone: 'bg-violet-600' },
  { value: 'TELEFONATA', label: 'Telefonata', icon: Phone, tone: 'bg-amber-500' },
  { value: 'ROGITO', label: 'Rogito', icon: CalendarCheck, tone: 'bg-emerald-600' },
];
const TYPE_META: Record<string, (typeof TYPES)[number]> = Object.fromEntries(TYPES.map((t) => [t.value, t]));

const PRIORITIES = [
  { value: 'ALTA', label: 'Alta', tone: 'bg-rose-50 text-rose-700' },
  { value: 'MEDIA', label: 'Media', tone: 'bg-amber-50 text-amber-800' },
  { value: 'BASSA', label: 'Bassa', tone: 'bg-slate-100 text-slate-600' },
];
const PRIORITY_TONE: Record<string, string> = Object.fromEntries(PRIORITIES.map((p) => [p.value, p.tone]));

const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

function dayLabel(d: Date, now: number) {
  const today = new Date(now);
  const tomorrow = new Date(now + 86400000);
  if (dayKey(d) === dayKey(today)) return 'Oggi';
  if (dayKey(d) === dayKey(tomorrow)) return 'Domani';
  return d.toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' });
}

function Stat({ icon: Icon, label, value, warn = false }: { icon: LucideIcon; label: string; value: number; warn?: boolean }) {
  return (
    <div className={`rounded-2xl border px-4 py-3 ${warn ? 'border-amber-300/40 bg-amber-400/10' : 'border-white/10 bg-white/5'}`}>
      <p className={`flex items-center gap-1.5 text-[11px] font-semibold ${warn ? 'text-amber-200' : 'text-slate-300'}`}>
        <Icon className="h-3.5 w-3.5" /> {label}
      </p>
      <p className="mt-1 text-2xl font-extrabold tabular-nums tracking-tight text-white">{value}</p>
    </div>
  );
}

function AppointmentRow({ a, muted = false, onStatus }: { a: Appointment; muted?: boolean; onStatus: (a: Appointment, status: string) => void }) {
  const meta = TYPE_META[a.type] || { label: a.type, icon: Calendar, tone: 'bg-slate-500' };
  const d = new Date(a.startsAt);
  return (
    <div className={`flex items-start gap-3 rounded-xl border border-slate-100 p-3 ${muted ? 'bg-slate-50' : 'bg-white'}`}>
      <div className="w-12 shrink-0 text-center">
        <p className="text-sm font-extrabold tabular-nums text-[#0B192C]">{d.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}</p>
        {muted && <p className="text-[10px] text-slate-400">{d.toLocaleDateString('it-IT', { day: '2-digit', month: 'short' })}</p>}
      </div>
      <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg text-white ${meta.tone} ${muted ? 'opacity-50' : ''}`}>
        <meta.icon className="h-4 w-4" />
      </span>
      <div className="min-w-0 flex-1">
        <p className={`truncate text-sm font-bold ${muted ? 'text-slate-500' : 'text-[#0B192C]'}`}>{a.title}</p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-500">
          <span className="font-semibold">{meta.label}</span>
          {a.location && (
            <span className="inline-flex items-center gap-1">
              <MapPin className="h-3 w-3" /> {a.location}
            </span>
          )}
          {a.contact && (
            <span className="inline-flex items-center gap-1">
              <User className="h-3 w-3" />
              {a.contact.id ? (
                <Link href={`/contatti/${a.contact.id}`} className="hover:text-teal-700 hover:underline">
                  {a.contact.firstName} {a.contact.lastName}
                </Link>
              ) : (
                `${a.contact.firstName} ${a.contact.lastName}`
              )}
            </span>
          )}
          {muted && a.status !== 'PROGRAMMATO' && (
            <span className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${a.status === 'COMPLETATO' ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>
              {a.status === 'COMPLETATO' ? 'Fatto' : 'Annullato'}
            </span>
          )}
        </p>
      </div>
      {a.status === 'PROGRAMMATO' && (
        <div className="flex shrink-0 gap-1">
          <button onClick={() => onStatus(a, 'COMPLETATO')} className="rounded-lg border border-slate-200 p-1.5 text-emerald-700 hover:border-emerald-400 hover:bg-emerald-50" title="Segna come fatto">
            <Check className="h-4 w-4" />
          </button>
          <button onClick={() => onStatus(a, 'ANNULLATO')} className="rounded-lg border border-slate-200 p-1.5 text-slate-400 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-600" title="Annulla">
            <Ban className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
}

export default function AgendaPage() {
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [contacts, setContacts] = useState<ContactOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [now, setNow] = useState(0);
  const [reloadKey, setReloadKey] = useState(0);
  const [showNew, setShowNew] = useState(false);
  const [showPast, setShowPast] = useState(false);
  const [taskFilter, setTaskFilter] = useState<'open' | 'done'>('open');
  const [error, setError] = useState('');
  const [newAppt, setNewAppt] = useState({ title: '', type: 'VISITA_IMMOBILE', startsAt: '', location: '', contactId: '' });
  const [newTask, setNewTask] = useState({ title: '', priority: 'MEDIA', dueDate: '' });

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetch('/api/appointments').then((r) => (r.ok ? r.json() : null)),
      fetch('/api/contacts').then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([d, c]) => {
        if (cancelled) return;
        setNow(Date.now());
        if (d) {
          setAppointments(d.appointments || []);
          setTasks(d.tasks || []);
        }
        if (c) setContacts(c.contacts || []);
        setLoading(false);
      })
      .catch(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const reload = () => setReloadKey((k) => k + 1);

  async function createAppointment(e?: FormEvent) {
    e?.preventDefault();
    if (!newAppt.title.trim() || !newAppt.startsAt) {
      setError('Indica titolo, data e ora.');
      return;
    }
    const res = await fetch('/api/appointments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...newAppt, contactId: newAppt.contactId || undefined }),
    });
    if (res.ok) {
      setShowNew(false);
      setError('');
      setNewAppt({ title: '', type: 'VISITA_IMMOBILE', startsAt: '', location: '', contactId: '' });
      reload();
    } else setError('Salvataggio non riuscito.');
  }

  async function setStatus(a: Appointment, status: string) {
    setAppointments((prev) => prev.map((x) => (x.id === a.id ? { ...x, status } : x)));
    await fetch('/api/appointments', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: a.id, status }),
    });
  }

  async function createTask(e: FormEvent) {
    e.preventDefault();
    if (!newTask.title.trim()) return;
    await fetch('/api/appointments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'TASK', title: newTask.title.trim(), priority: newTask.priority, dueDate: newTask.dueDate || undefined }),
    });
    setNewTask({ title: '', priority: 'MEDIA', dueDate: '' });
    reload();
  }

  async function toggleTask(t: TaskItem) {
    setTasks((prev) => prev.map((x) => (x.id === t.id ? { ...x, isCompleted: !x.isCompleted } : x)));
    await fetch('/api/appointments', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'TASK', id: t.id, isCompleted: !t.isCompleted }),
    });
  }

  const { upcomingGroups, past, todayCount, weekCount } = useMemo(() => {
    const startToday = new Date(now);
    startToday.setHours(0, 0, 0, 0);
    const upcoming = appointments.filter((a) => now && new Date(a.startsAt) >= startToday && a.status === 'PROGRAMMATO');
    const groups = new Map<string, { label: string; items: Appointment[] }>();
    for (const a of upcoming) {
      const d = new Date(a.startsAt);
      const k = dayKey(d);
      if (!groups.has(k)) groups.set(k, { label: dayLabel(d, now), items: [] });
      groups.get(k)!.items.push(a);
    }
    return {
      upcomingGroups: [...groups.values()],
      past: appointments.filter((a) => !upcoming.includes(a)).reverse(),
      todayCount: upcoming.filter((a) => dayKey(new Date(a.startsAt)) === dayKey(new Date(now))).length,
      weekCount: upcoming.filter((a) => new Date(a.startsAt).getTime() < now + 7 * 86400000).length,
    };
  }, [appointments, now]);

  const openTasks = tasks.filter((t) => !t.isCompleted);
  const overdue = openTasks.filter((t) => t.dueDate && now && new Date(t.dueDate).getTime() < new Date(now).setHours(0, 0, 0, 0));
  const shownTasks = tasks.filter((t) => (taskFilter === 'open' ? !t.isCompleted : t.isCompleted));
  // spuntare un'attività o cambiare stato a un appuntamento non fa tornare alla prima pagina
  const pgTasks = usePaged(shownTasks, 20, taskFilter);
  const pgPast = usePaged(past, 20, String(showPast));

  return (
    <AppShell title="Agenda" subtitle="Appuntamenti, visite e cose da fare">
      <div className="space-y-6">
        <PageHero
          eyebrow="Agenda"
          title={now ? new Date(now).toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' }) : 'Agenda'}
          subtitle="Visite, valutazioni e acquisizioni in programma, e la lista delle cose da fare."
          actions={
            <button onClick={() => setShowNew(true)} className={heroPrimaryBtn}>
              <Plus className="h-4 w-4" /> Nuovo appuntamento
            </button>
          }
        >
          <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
            <Stat icon={Calendar} label="Oggi" value={todayCount} />
            <Stat icon={CalendarCheck} label="Prossimi 7 giorni" value={weekCount} />
            <Stat icon={ListTodo} label="Attività da fare" value={openTasks.length} />
            <Stat icon={Clock} label="Attività scadute" value={overdue.length} warn={overdue.length > 0} />
          </div>
        </PageHero>

        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_400px]">
          <Panel title="Appuntamenti in programma" icon={Calendar}>
            {loading ? (
              <div className="h-40 animate-pulse rounded-xl bg-slate-100" />
            ) : upcomingGroups.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 px-4 py-10 text-center">
                <Calendar className="mx-auto h-8 w-8 text-slate-300" />
                <p className="mt-2 text-sm font-bold text-[#0B192C]">Nessun appuntamento in programma</p>
                <button onClick={() => setShowNew(true)} className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-[#0B192C] px-4 py-2 text-xs font-bold text-white hover:bg-teal-700">
                  <Plus className="h-3.5 w-3.5" /> Fissa un appuntamento
                </button>
              </div>
            ) : (
              <div className="space-y-5">
                {upcomingGroups.map((g) => (
                  <div key={g.label}>
                    <p className={`mb-2 text-xs font-extrabold uppercase tracking-wide ${g.label === 'Oggi' ? 'text-teal-700' : 'text-slate-500'}`}>
                      {g.label} <span className="font-semibold text-slate-400">· {g.items.length}</span>
                    </p>
                    <div className="space-y-2">
                      {g.items.map((a) => (
                        <AppointmentRow key={a.id} a={a} onStatus={setStatus} />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {past.length > 0 && (
              <div className="mt-5 border-t border-slate-100 pt-4">
                <button onClick={() => setShowPast(!showPast)} className="text-xs font-bold text-slate-500 hover:text-[#0B192C]">
                  {showPast ? 'Nascondi' : 'Mostra'} passati e conclusi ({past.length})
                </button>
                {showPast && (
                  <div className="mt-3 space-y-2">
                    {pgPast.items.map((a) => (
                      <AppointmentRow key={a.id} a={a} muted onStatus={setStatus} />
                    ))}
                    <Pager {...pgPast} />
                  </div>
                )}
              </div>
            )}
          </Panel>

          <Panel
            title="Cose da fare"
            icon={ClipboardList}
            action={
              <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-[11px] font-bold">
                {(['open', 'done'] as const).map((f) => (
                  <button
                    key={f}
                    onClick={() => setTaskFilter(f)}
                    className={`rounded-md px-2.5 py-1 ${taskFilter === f ? 'bg-white text-teal-700 shadow-sm' : 'text-slate-500'}`}
                  >
                    {f === 'open' ? `Da fare ${openTasks.length}` : 'Fatte'}
                  </button>
                ))}
              </div>
            }
          >
            <form onSubmit={createTask} className="space-y-2 rounded-xl bg-slate-50 p-3">
              <input
                value={newTask.title}
                onChange={(e) => setNewTask({ ...newTask, title: e.target.value })}
                placeholder="Es. Richiamare il proprietario di Prati"
                className={`${inputCls} bg-white`}
              />
              <div className="flex flex-wrap items-center gap-1.5">
                {PRIORITIES.map((p) => (
                  <button
                    key={p.value}
                    type="button"
                    onClick={() => setNewTask({ ...newTask, priority: p.value })}
                    className={`rounded-full border px-2.5 py-1 text-[11px] font-bold transition ${
                      newTask.priority === p.value ? 'border-teal-600 bg-teal-600 text-white' : 'border-slate-200 bg-white text-slate-600'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
                <input
                  type="date"
                  value={newTask.dueDate}
                  onChange={(e) => setNewTask({ ...newTask, dueDate: e.target.value })}
                  className="ml-auto rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-600"
                  title="Scadenza"
                />
                <button type="submit" className="rounded-lg bg-[#0B192C] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-teal-700">
                  Aggiungi
                </button>
              </div>
            </form>

            <div className="mt-3 space-y-1">
              {shownTasks.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-500">{taskFilter === 'open' ? 'Niente da fare: ottimo!' : 'Nessuna attività completata.'}</p>
              ) : (
                pgTasks.items.map((t) => {
                  const late = !t.isCompleted && overdue.includes(t);
                  return (
                    <button
                      key={t.id}
                      onClick={() => toggleTask(t)}
                      className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition hover:bg-slate-50"
                    >
                      {t.isCompleted ? <CheckCircle2 className="h-5 w-5 shrink-0 text-teal-600" /> : <Circle className="h-5 w-5 shrink-0 text-slate-300" />}
                      <span className="min-w-0 flex-1">
                        <span className={`block truncate text-sm ${t.isCompleted ? 'text-slate-400 line-through' : 'font-semibold text-slate-800'}`}>{t.title}</span>
                        {t.dueDate && (
                          <span className={`text-[11px] ${late ? 'font-bold text-rose-600' : 'text-slate-500'}`}>
                            {late ? 'Scaduta il ' : 'Entro il '}
                            {new Date(t.dueDate).toLocaleDateString('it-IT', { day: '2-digit', month: 'short' })}
                          </span>
                        )}
                      </span>
                      <span className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-bold ${PRIORITY_TONE[t.priority] || PRIORITY_TONE.MEDIA}`}>
                        {t.priority.toLowerCase()}
                      </span>
                    </button>
                  );
                })
              )}
              <Pager {...pgTasks} />
            </div>
          </Panel>
        </div>
      </div>

      {showNew && (
        <Modal
          title="Nuovo appuntamento"
          onClose={() => setShowNew(false)}
          footer={
            <>
              <button type="button" onClick={() => setShowNew(false)} className={secondaryBtn}>
                Annulla
              </button>
              <button type="button" onClick={() => createAppointment()} className={primaryBtn}>
                Salva appuntamento
              </button>
            </>
          }
        >
          <form onSubmit={createAppointment} className="space-y-4">
            <div>
              <span className="mb-1.5 block text-xs font-bold text-slate-700">Tipo</span>
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                {TYPES.map((t) => {
                  const active = newAppt.type === t.value;
                  return (
                    <button
                      key={t.value}
                      type="button"
                      onClick={() => setNewAppt({ ...newAppt, type: t.value })}
                      className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-semibold transition ${
                        active ? 'border-teal-600 bg-teal-600 text-white' : 'border-slate-200 text-slate-700 hover:border-teal-500'
                      }`}
                    >
                      <t.icon className={`h-3.5 w-3.5 ${active ? '' : 'text-teal-600'}`} /> {t.label}
                    </button>
                  );
                })}
              </div>
            </div>
            <Field label="Titolo">
              <input value={newAppt.title} onChange={(e) => setNewAppt({ ...newAppt, title: e.target.value })} className={inputCls} placeholder="Es. Visita trilocale Monteverde" />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Data e ora">
                <input type="datetime-local" value={newAppt.startsAt} onChange={(e) => setNewAppt({ ...newAppt, startsAt: e.target.value })} className={inputCls} />
              </Field>
              <Field label="Luogo">
                <input value={newAppt.location} onChange={(e) => setNewAppt({ ...newAppt, location: e.target.value })} className={inputCls} placeholder="Indirizzo o zona" />
              </Field>
            </div>
            <Field label="Con chi" hint={contacts.length === 0 ? 'Nessun contatto in rubrica.' : undefined}>
              <select value={newAppt.contactId} onChange={(e) => setNewAppt({ ...newAppt, contactId: e.target.value })} className={inputCls}>
                <option value="">Nessun contatto</option>
                {contacts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.firstName} {c.lastName}
                  </option>
                ))}
              </select>
            </Field>
            {error && <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">{error}</p>}
          </form>
        </Modal>
      )}
    </AppShell>
  );
}
