'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Download, FileText, Lightbulb, Loader2, Lock, MessageSquareReply, Paperclip, Pencil, Send, Trash2, X } from 'lucide-react';
import AppShell from '@/components/AppShell';
import Pager, { usePaged } from '@/components/Pager';
import { IDEA_ATTACHMENT_MAX_BYTES, IDEA_ATTACHMENT_MAX_COUNT, IDEA_CATEGORIES, IDEA_PRIORITIES, IDEA_STATUSES } from '@/lib/ideas';

interface Idea {
  id: string;
  authorEmail: string;
  authorName: string;
  category: string;
  priority: string;
  title: string;
  body: string;
  status: string;
  reply: string | null;
  implementedIn: string | null;
  createdAt: string;
  updatedAt: string;
  attachments?: Attachment[];
}

interface Attachment {
  id: string;
  fileName: string;
  mimeType: string;
  size: number;
  uploadedBy: string;
}

interface Data {
  items: Idea[];
  me: { email: string; canWrite: boolean; canMaintain: boolean };
}

const STATUS_TONE: Record<string, string> = {
  NUOVA: 'bg-violet-100 text-violet-800',
  IN_VALUTAZIONE: 'bg-sky-100 text-sky-800',
  IN_LAVORAZIONE: 'bg-amber-100 text-amber-800',
  IMPLEMENTATA: 'bg-emerald-100 text-emerald-800',
  NON_FATTIBILE: 'bg-slate-200 text-slate-700',
  SCARTATA: 'bg-slate-200 text-slate-600',
};
const PRIORITY_TONE: Record<string, string> = { ALTA: 'text-rose-700', MEDIA: 'text-amber-700', BASSA: 'text-slate-500' };

const size = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1).replace('.', ',')} MB`);

/** Carica i file uno per volta (ognuno entro il limite di una richiesta); restituisce gli errori da mostrare. */
async function uploadFiles(ideaId: string, files: File[]): Promise<string[]> {
  const errors: string[] = [];
  for (const f of files) {
    if (f.size > IDEA_ATTACHMENT_MAX_BYTES) {
      errors.push(`${f.name}: troppo grande (massimo ${Math.round(IDEA_ATTACHMENT_MAX_BYTES / 1024 / 1024)} MB)`);
      continue;
    }
    const fd = new FormData();
    fd.append('file', f);
    const r = await fetch(`/api/idee/${ideaId}/allegati`, { method: 'POST', body: fd }).catch(() => null);
    if (!r?.ok) {
      const j = await r?.json().catch(() => null);
      errors.push(`${f.name}: ${j?.error || 'caricamento non riuscito'}`);
    }
  }
  return errors;
}

const fmt = (d: string) => new Date(d).toLocaleDateString('it-IT', { day: '2-digit', month: 'short', year: 'numeric' });

export default function IdeePage() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({ title: '', body: '', category: 'NUOVA_FUNZIONE', priority: 'MEDIA' });
  const [editing, setEditing] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [filter, setFilter] = useState<'aperte' | 'tutte'>('aperte');
  // file scelti per la nuova idea (si caricano dopo averla creata)
  const [files, setFiles] = useState<File[]>([]);
  const [uploading, setUploading] = useState<string | null>(null);

  const attach = async (ideaId: string, list: File[]) => {
    if (!list.length) return;
    setUploading(ideaId);
    const errors = await uploadFiles(ideaId, list);
    setUploading(null);
    if (errors.length) alert(`Alcuni file non sono stati allegati:\n${errors.join('\n')}`);
    void load();
  };

  const removeAttachment = async (ideaId: string, a: Attachment) => {
    if (!confirm(`Togliere l’allegato “${a.fileName}”?`)) return;
    const r = await fetch(`/api/idee/${ideaId}/allegati/${a.id}`, { method: 'DELETE' });
    if (r.ok) void load();
  };

  const load = useCallback(async () => {
    setLoading(true);
    const r = await fetch('/api/idee');
    if (r.status === 403 || r.status === 401) {
      setError('Questa pagina è riservata.');
      setLoading(false);
      return;
    }
    const j = await r.json().catch(() => null);
    if (!r.ok || !j) setError(j?.error || 'Errore nel caricamento');
    else setData(j);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const submit = async () => {
    if (form.title.trim().length < 3 || form.body.trim().length < 3) return;
    setSaving(true);
    const r = editing
      ? await fetch(`/api/idee/${editing}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form) })
      : await fetch('/api/idee', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form) });
    if (r.ok) {
      const j = await r.json().catch(() => null);
      const ideaId: string | undefined = editing || j?.item?.id;
      if (ideaId && files.length) {
        const errors = await uploadFiles(ideaId, files);
        if (errors.length) alert(`L’idea è salvata, ma alcuni file non sono stati allegati:\n${errors.join('\n')}`);
      }
      setSaving(false);
      setFiles([]);
      setForm({ title: '', body: '', category: 'NUOVA_FUNZIONE', priority: 'MEDIA' });
      setEditing(null);
      void load();
    } else {
      setSaving(false);
      const j = await r.json().catch(() => null);
      alert(j?.error || 'Salvataggio non riuscito');
    }
  };

  const remove = async (id: string) => {
    if (!confirm('Cancellare questa idea?')) return;
    const r = await fetch(`/api/idee/${id}`, { method: 'DELETE' });
    if (r.ok) void load();
  };

  const maintain = async (id: string, patch: Partial<Pick<Idea, 'status' | 'reply' | 'implementedIn'>>) => {
    const r = await fetch(`/api/idee/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(patch) });
    if (r.ok) void load();
  };

  const items = useMemo(
    () => (data?.items || []).filter((i) => filter === 'tutte' || !['IMPLEMENTATA', 'NON_FATTIBILE', 'SCARTATA'].includes(i.status)),
    [data, filter]
  );
  // rispondere o cambiare stato ricarica la lista ma non fa tornare alla prima pagina
  const pg = usePaged(items, 20, filter);
  const count = (s: string) => (data?.items || []).filter((i) => i.status === s).length;

  return (
    <AppShell title="Idee per vHouse" subtitle="Ipotesi e richieste: le leggo e le valuto prima di ogni aggiornamento">
      {error ? (
        <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
          <Lock className="h-4 w-4" /> {error}
        </div>
      ) : (
        <div className="space-y-5">
          <section className="vh-hero relative overflow-hidden rounded-3xl bg-[#0B192C] p-5 text-slate-200 shadow-lg sm:p-6">
            <div className="pointer-events-none absolute -right-20 -top-24 h-72 w-72 rounded-full bg-violet-500/25 blur-3xl" />
            <div className="relative grid gap-5 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
              <div>
                <h2 className="flex items-center gap-2 text-lg font-bold text-white">
                  <Lightbulb className="h-5 w-5 text-violet-300" /> Come funziona
                </h2>
                <p className="mt-1.5 max-w-3xl text-[13px] leading-relaxed text-slate-300">
                  Scrivi qui un’idea, un’ipotesi o qualcosa che non ti torna, con parole tue: <strong className="text-white">cosa vorresti</strong> e{' '}
                  <strong className="text-white">perché ti servirebbe</strong> (un esempio concreto aiuta molto). Prima di ogni aggiornamento dell’app le leggo tutte:
                  quelle utili e fattibili le realizzo, alle altre rispondo spiegando perché no o cosa servirebbe.
                </p>
                <p className="mt-2 flex items-center gap-1.5 text-[12px] text-slate-400">
                  <Lock className="h-3.5 w-3.5" /> Pagina visibile solo a Vito e Daniele.
                </p>
              </div>
              <div className="grid grid-cols-3 gap-2 text-center">
                {[
                  ['NUOVA', 'nuove'],
                  ['IN_LAVORAZIONE', 'in lavorazione'],
                  ['IMPLEMENTATA', 'realizzate'],
                ].map(([s, l]) => (
                  <div key={s} className="rounded-2xl bg-white/5 px-4 py-3">
                    <div className="text-2xl font-bold text-white">{count(s)}</div>
                    <div className="text-[11px] text-slate-400">{l}</div>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {data?.me.canWrite && (
            <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <h3 className="text-sm font-bold text-slate-900">{editing ? 'Modifica l’idea' : 'Nuova idea'}</h3>
              <div className="mt-3 grid gap-3">
                <input
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="In breve (es. “Avvisami quando un’asta va deserta in zona Prati”)"
                  maxLength={200}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-violet-400"
                />
                <textarea
                  value={form.body}
                  onChange={(e) => setForm({ ...form, body: e.target.value })}
                  rows={6}
                  placeholder="Cosa vorresti, perché ti servirebbe, un esempio concreto (link di un annuncio, una zona, un caso reale)…"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm leading-relaxed outline-none focus:border-violet-400"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-dashed border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:border-violet-400 hover:text-violet-700">
                    <Paperclip className="h-3.5 w-3.5" /> Allega file
                    <input
                      type="file"
                      multiple
                      className="hidden"
                      onChange={(e) => {
                        const picked = Array.from(e.target.files || []);
                        setFiles((f) => [...f, ...picked].slice(0, IDEA_ATTACHMENT_MAX_COUNT));
                        e.target.value = '';
                      }}
                    />
                  </label>
                  {files.map((f, k) => (
                    <span key={`${f.name}-${k}`} className="inline-flex items-center gap-1 rounded-full bg-violet-50 px-2.5 py-1 text-[11px] text-violet-800">
                      <FileText className="h-3 w-3" /> {f.name} · {size(f.size)}
                      {f.size > IDEA_ATTACHMENT_MAX_BYTES && <b className="text-rose-600"> troppo grande</b>}
                      <button onClick={() => setFiles((l) => l.filter((_, j) => j !== k))} className="ml-0.5 text-violet-400 hover:text-violet-800" title="Togli">
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
                <p className="-mt-1 text-[11px] text-slate-400">
                  Excel, PDF, foto, Word, CSV… fino a {Math.round(IDEA_ATTACHMENT_MAX_BYTES / 1024 / 1024)} MB l’uno, al massimo {IDEA_ATTACHMENT_MAX_COUNT} per idea.
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="rounded-xl border border-slate-200 px-2 py-1.5 text-xs">
                    {Object.entries(IDEA_CATEGORIES).map(([k, l]) => (
                      <option key={k} value={k}>
                        {l}
                      </option>
                    ))}
                  </select>
                  <select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })} className="rounded-xl border border-slate-200 px-2 py-1.5 text-xs">
                    {IDEA_PRIORITIES.map((p) => (
                      <option key={p} value={p}>
                        Priorità {p.toLowerCase()}
                      </option>
                    ))}
                  </select>
                  <div className="ml-auto flex gap-2">
                    {editing && (
                      <button
                        onClick={() => {
                          setEditing(null);
                          setForm({ title: '', body: '', category: 'NUOVA_FUNZIONE', priority: 'MEDIA' });
                        }}
                        className="rounded-xl px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100"
                      >
                        Annulla
                      </button>
                    )}
                    <button
                      onClick={submit}
                      disabled={saving || form.title.trim().length < 3 || form.body.trim().length < 3}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-4 py-2 text-xs font-semibold text-white hover:bg-violet-700 disabled:opacity-50"
                    >
                      {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />} {editing ? 'Salva' : 'Invia'}
                    </button>
                  </div>
                </div>
              </div>
            </section>
          )}

          <div className="flex items-center gap-2 text-xs">
            {(['aperte', 'tutte'] as const).map((f) => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                className={`rounded-full px-3 py-1 font-semibold ${filter === f ? 'bg-slate-900 text-white' : 'bg-white text-slate-600 ring-1 ring-slate-200'}`}
              >
                {f === 'aperte' ? 'Da fare' : 'Tutte'}
              </button>
            ))}
          </div>

          {loading && !data ? (
            <div className="flex items-center gap-2 text-sm text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin" /> Caricamento…
            </div>
          ) : items.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">Nessuna idea {filter === 'aperte' ? 'da fare' : ''}.</div>
          ) : (
            <div className="space-y-3">
              {pg.items.map((i) => {
                const mine = i.authorEmail === data?.me.email.toLowerCase();
                return (
                  <article key={i.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${STATUS_TONE[i.status] || 'bg-slate-100'}`}>{IDEA_STATUSES[i.status] || i.status}</span>
                      <span className="text-[11px] text-slate-500">{IDEA_CATEGORIES[i.category] || i.category}</span>
                      <span className={`text-[11px] font-semibold ${PRIORITY_TONE[i.priority] || ''}`}>priorità {i.priority.toLowerCase()}</span>
                      <span className="ml-auto text-[11px] text-slate-400">
                        {i.authorName} · {fmt(i.createdAt)}
                      </span>
                    </div>
                    <h3 className="mt-2 text-sm font-bold text-slate-900">{i.title}</h3>
                    <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-slate-700">{i.body}</p>
                    {!!i.attachments?.length && (
                      <div className="mt-2 flex flex-wrap gap-2">
                        {i.attachments.map((a) => (
                          <span key={a.id} className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs">
                            <a
                              href={`/api/idee/${i.id}/allegati/${a.id}`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1.5 font-semibold text-violet-700 hover:underline"
                              title="Apri o scarica"
                            >
                              <Download className="h-3.5 w-3.5" /> {a.fileName}
                            </a>
                            <span className="text-slate-400">{size(a.size)}</span>
                            {(a.uploadedBy === data?.me.email.toLowerCase() || data?.me.canMaintain) && (
                              <button onClick={() => removeAttachment(i.id, a)} className="text-slate-400 hover:text-rose-600" title="Togli l’allegato">
                                <X className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </span>
                        ))}
                      </div>
                    )}

                    {i.reply && (
                      <div className="mt-3 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900">
                        <div className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-emerald-700">
                          {i.status === 'IMPLEMENTATA' ? <CheckCircle2 className="h-3.5 w-3.5" /> : <MessageSquareReply className="h-3.5 w-3.5" />} Risposta
                          {i.implementedIn && <span className="normal-case">· versione {i.implementedIn}</span>}
                        </div>
                        <p className="whitespace-pre-wrap leading-relaxed">{i.reply}</p>
                      </div>
                    )}

                    <div className="mt-3 flex flex-wrap items-center gap-3 text-xs">
                      {(data?.me.canWrite || data?.me.canMaintain) && (i.attachments?.length || 0) < IDEA_ATTACHMENT_MAX_COUNT && (
                        <label className="inline-flex cursor-pointer items-center gap-1 font-semibold text-slate-600 hover:text-violet-700">
                          {uploading === i.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Paperclip className="h-3.5 w-3.5" />}
                          {uploading === i.id ? 'Caricamento…' : 'Allega file'}
                          <input
                            type="file"
                            multiple
                            className="hidden"
                            disabled={uploading === i.id}
                            onChange={(e) => {
                              const picked = Array.from(e.target.files || []).slice(0, IDEA_ATTACHMENT_MAX_COUNT - (i.attachments?.length || 0));
                              e.target.value = '';
                              void attach(i.id, picked);
                            }}
                          />
                        </label>
                      )}
                      {mine && i.status === 'NUOVA' && (
                        <>
                          <button
                            onClick={() => {
                              setEditing(i.id);
                              setForm({ title: i.title, body: i.body, category: i.category, priority: i.priority });
                              window.scrollTo({ top: 0, behavior: 'smooth' });
                            }}
                            className="inline-flex items-center gap-1 font-semibold text-slate-600 hover:text-slate-900"
                          >
                            <Pencil className="h-3.5 w-3.5" /> Modifica
                          </button>
                          <button onClick={() => remove(i.id)} className="inline-flex items-center gap-1 font-semibold text-rose-600 hover:text-rose-800">
                            <Trash2 className="h-3.5 w-3.5" /> Cancella
                          </button>
                        </>
                      )}
                      {data?.me.canMaintain && (
                        <>
                          <select value={i.status} onChange={(e) => maintain(i.id, { status: e.target.value })} className="rounded-lg border border-slate-200 px-2 py-1 text-xs">
                            {Object.entries(IDEA_STATUSES).map(([k, l]) => (
                              <option key={k} value={k}>
                                {l}
                              </option>
                            ))}
                          </select>
                          <button
                            onClick={() => {
                              const reply = prompt('Risposta per Vito', i.reply || '');
                              if (reply !== null) void maintain(i.id, { reply });
                            }}
                            className="inline-flex items-center gap-1 font-semibold text-violet-700 hover:underline"
                          >
                            <MessageSquareReply className="h-3.5 w-3.5" /> Rispondi
                          </button>
                        </>
                      )}
                    </div>
                  </article>
                );
              })}
              <Pager {...pg} />
            </div>
          )}
        </div>
      )}
    </AppShell>
  );
}
