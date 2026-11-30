'use client';

import { useEffect, useState } from 'react';
import AppShell from '@/components/AppShell';
import { Calendar, CheckCircle2, Circle, Plus, MapPin } from 'lucide-react';

interface Appointment {
  id: string;
  title: string;
  type: string;
  startsAt: string;
  location: string | null;
  status: string;
  contact: { firstName: string; lastName: string } | null;
}

interface TaskItem {
  id: string;
  title: string;
  priority: string;
  isCompleted: boolean;
  dueDate: string | null;
}

export default function AgendaPage() {
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [newAppt, setNewAppt] = useState({
    title: '',
    type: 'VISITA_IMMOBILE',
    startsAt: '',
    location: '',
  });
  const [newTaskTitle, setNewTaskTitle] = useState('');

  async function load() {
    const res = await fetch('/api/appointments');
    if (res.ok) {
      const d = await res.json();
      setAppointments(d.appointments || []);
      setTasks(d.tasks || []);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function createAppointment(e: React.FormEvent) {
    e.preventDefault();
    if (!newAppt.title || !newAppt.startsAt) return;
    await fetch('/api/appointments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newAppt),
    });
    setNewAppt({ title: '', type: 'VISITA_IMMOBILE', startsAt: '', location: '' });
    load();
  }

  async function createTask(e: React.FormEvent) {
    e.preventDefault();
    if (!newTaskTitle.trim()) return;
    await fetch('/api/appointments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'TASK', title: newTaskTitle }),
    });
    setNewTaskTitle('');
    load();
  }

  async function toggleTask(t: TaskItem) {
    await fetch('/api/appointments', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'TASK', id: t.id, isCompleted: !t.isCompleted }),
    });
    load();
  }

  return (
    <AppShell
      title="Agenda & Attività Commerciali"
      subtitle="Appuntamenti di visita, valutazioni, acquisizioni e promemoria operativi"
    >
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
          <h3 className="text-sm font-bold text-[#0B192C] flex items-center gap-2">
            <Calendar className="h-4 w-4 text-teal-600" /> Appuntamenti
          </h3>

          <form onSubmit={createAppointment} className="grid grid-cols-1 sm:grid-cols-2 gap-2 bg-slate-50 p-3 rounded-xl">
            <input
              required
              placeholder="Titolo appuntamento"
              value={newAppt.title}
              onChange={(e) => setNewAppt({ ...newAppt, title: e.target.value })}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs sm:col-span-2"
            />
            <select
              value={newAppt.type}
              onChange={(e) => setNewAppt({ ...newAppt, type: e.target.value })}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
            >
              <option value="VISITA_IMMOBILE">Visita immobile</option>
              <option value="VALUTAZIONE">Valutazione</option>
              <option value="ACQUISIZIONE">Acquisizione incarico</option>
              <option value="TELEFONATA">Telefonata programmata</option>
            </select>
            <input
              required
              type="datetime-local"
              value={newAppt.startsAt}
              onChange={(e) => setNewAppt({ ...newAppt, startsAt: e.target.value })}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
            />
            <input
              placeholder="Luogo / Quartiere"
              value={newAppt.location}
              onChange={(e) => setNewAppt({ ...newAppt, location: e.target.value })}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1 rounded-lg bg-[#0B192C] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#132844]"
            >
              <Plus className="h-3.5 w-3.5" /> Aggiungi
            </button>
          </form>

          <div className="divide-y divide-slate-100">
            {appointments.map((a) => (
              <div key={a.id} className="py-3 flex items-center justify-between text-xs">
                <div>
                  <p className="font-bold text-[#0B192C]">{a.title}</p>
                  <p className="text-slate-500 flex items-center gap-2 mt-0.5">
                    <span>{new Date(a.startsAt).toLocaleString('it-IT')}</span>
                    {a.location && (
                      <span className="flex items-center gap-0.5">
                        <MapPin className="h-3 w-3" /> {a.location}
                      </span>
                    )}
                  </p>
                </div>
                <span className="rounded bg-teal-50 px-2 py-0.5 text-[10px] font-bold text-teal-800">
                  {a.type}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
          <h3 className="text-sm font-bold text-[#0B192C]">Attività &amp; Promemoria</h3>

          <form onSubmit={createTask} className="flex gap-2">
            <input
              value={newTaskTitle}
              onChange={(e) => setNewTaskTitle(e.target.value)}
              placeholder="Nuova attività (es. Richiamare proprietario Prati)..."
              className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <button
              type="submit"
              className="rounded-lg bg-teal-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-700"
            >
              Aggiungi
            </button>
          </form>

          <div className="divide-y divide-slate-100">
            {tasks.length === 0 ? (
              <p className="text-xs text-slate-500 py-4">Nessuna attività in sospeso.</p>
            ) : (
              tasks.map((t) => (
                <button
                  key={t.id}
                  onClick={() => toggleTask(t)}
                  className="w-full py-2.5 flex items-center gap-2.5 text-left text-xs hover:bg-slate-50 px-2 rounded-lg"
                >
                  {t.isCompleted ? (
                    <CheckCircle2 className="h-4 w-4 text-teal-600 shrink-0" />
                  ) : (
                    <Circle className="h-4 w-4 text-slate-400 shrink-0" />
                  )}
                  <span className={t.isCompleted ? 'line-through text-slate-400' : 'text-slate-800 font-medium'}>
                    {t.title}
                  </span>
                </button>
              ))
            )}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
