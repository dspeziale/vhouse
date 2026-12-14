'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import Link from 'next/link';
import AppShell from '@/components/AppShell';
import TelegramPanel from './TelegramPanel';
import EmailPanel from './EmailPanel';
import NotificationPrefsPanel from './NotificationPrefsPanel';
import { PhoneBridgeSetting } from '@/components/PhoneBridge';
import { PageHero, Panel, inputCls } from '@/components/crm/ui';
import { CalendarClock, Database, Smartphone, Download, KeyRound, MapPin, Plug, Plus, Search, ShieldCheck, UserRound } from 'lucide-react';

interface LocationItem {
  id: string;
  name: string;
  type: string;
  municipio: string | null;
  toponymCode: string | null;
  cap: string | null;
  postalCodes: string[];
  _count: { properties: number };
}

const INTEGRATIONS = [
  { key: 'SCRAPER_ALLOWED_DOMAINS', label: 'Siti da cui importare', desc: 'Domini delle agenzie e dei portali d’asta che il crawler può leggere.' },
  { key: 'REFRESH_TIME / REFRESH_DAYS', label: 'Aggiornamento automatico', desc: 'Orario e giorni dell’aggiornamento degli immobili (default ogni notte alle 03:00).' },
  { key: 'TELEGRAM_BOT_TOKEN', label: 'Bot Telegram', desc: 'Notifiche su Telegram e comandi /oggi, /opportunita, /stato. Token da @BotFather.' },
  { key: 'GEMINI_API_KEY', label: 'Sintesi AI avanzata', desc: 'Testi più ricchi nelle analisi e nell’assistente AI.' },
  { key: 'FEED_XML_URL', label: 'Feed di un’agenzia', desc: 'Collega un feed JSON/XML autorizzato di agenzia o costruttore.' },
  { key: 'GMAIL_USER / GMAIL_APP_PASSWORD', label: 'Email (Gmail)', desc: 'Notifiche e credenziali via email con una password per le app di Google. In alternativa SMTP_HOST / SMTP_USER / SMTP_PASS, oppure la casella degli avvisi IMAP_USER / IMAP_PASSWORD.' },
];

export default function ImpostazioniPage() {
  const [locations, setLocations] = useState<LocationItem[]>([]);
  const [user, setUser] = useState<{ name: string; email: string; role: string } | null>(null);
  const [zoneName, setZoneName] = useState('');
  const [zoneMunicipio, setZoneMunicipio] = useState('');
  const [zoneQuery, setZoneQuery] = useState('');
  const [zoneType, setZoneType] = useState<'QUARTIERE' | 'COMUNE'>('QUARTIERE');
  const [msg, setMsg] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    Promise.all([fetch('/api/locations').then((r) => (r.ok ? r.json() : null)), fetch('/api/auth/me').then((r) => (r.ok ? r.json() : null))])
      .then(([l, u]) => {
        if (cancelled) return;
        if (l) setLocations(l.locations || []);
        if (u?.user) setUser(u.user);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const [importingZones, setImportingZones] = useState(false);
  async function importZones() {
    setImportingZones(true);
    const res = await fetch('/api/admin/zones', { method: 'POST' });
    const d = await res.json().catch(() => ({}));
    setImportingZones(false);
    if (!res.ok) return setMsg(d.error || 'Aggiornamento delle zone non riuscito');
    setMsg(`Zone di Roma: ${d.created} nuove, ${d.updated} aggiornate con i CAP, ${d.propertiesLinked} immobili collegati.`);
    setReloadKey((k) => k + 1);
  }

  async function addZone(e: FormEvent) {
    e.preventDefault();
    if (!zoneName.trim()) return;
    const res = await fetch('/api/locations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: zoneName.trim(), type: 'QUARTIERE', municipality: 'Roma', municipio: zoneMunicipio.trim() || undefined }),
    });
    if (res.ok) {
      setZoneName('');
      setMsg(`Zona “${zoneName.trim()}” aggiunta.`);
      setReloadKey((k) => k + 1);
    } else setMsg('Zona non aggiunta: forse esiste già.');
  }

  const counts = useMemo(
    () => ({
      QUARTIERE: locations.filter((l) => l.type === 'QUARTIERE').length,
      COMUNE: locations.filter((l) => l.type === 'COMUNE').length,
    }),
    [locations]
  );
  const shown = useMemo(() => {
    const t = zoneQuery.trim().toLowerCase();
    return locations
      .filter(
        (l) =>
          l.type === zoneType &&
          (!t ||
            l.name.toLowerCase().includes(t) ||
            (l.municipio || '').toLowerCase().includes(t) ||
            (l.toponymCode || '').toLowerCase().includes(t) ||
            (l.postalCodes || []).some((c) => c.includes(t)))
      )
      .sort((a, b) => b._count.properties - a._count.properties || a.name.localeCompare(b.name, 'it'));
  }, [locations, zoneQuery, zoneType]);

  return (
    <AppShell title="Impostazioni" subtitle="Account, zone, privacy e integrazioni">
      <div className="space-y-6">
        <PageHero eyebrow="Impostazioni" title="Configurazione dello spazio di lavoro" subtitle="Zone geografiche, esportazione dei dati personali e servizi collegati." />

        {msg && (
          <div className="flex items-center justify-between rounded-xl border border-teal-200 bg-teal-50 px-4 py-2.5 text-xs text-teal-900">
            <span>{msg}</span>
            <button onClick={() => setMsg(null)} className="font-bold text-teal-700">
              ✕
            </button>
          </div>
        )}

        <div className="grid gap-6 lg:grid-cols-3">
          <Panel title="Il tuo account" icon={UserRound}>
            {user ? (
              <div className="space-y-2">
                <div className="flex items-center gap-3 rounded-xl bg-slate-50 p-3">
                  <span className="grid h-11 w-11 place-items-center rounded-xl bg-teal-600 text-sm font-extrabold text-white">{user.name.slice(0, 1).toUpperCase()}</span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-[#0B192C]">{user.name}</p>
                    <p className="truncate text-xs text-slate-500">{user.email}</p>
                  </div>
                  <span className="ml-auto rounded-md bg-[#0B192C] px-1.5 py-0.5 text-[10px] font-bold text-white">{user.role}</span>
                </div>
                <p className="flex items-start gap-1.5 rounded-xl bg-amber-50 p-2.5 text-[11px] text-amber-900">
                  <KeyRound className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  Se stai usando la password demo del README, cambiala: chiunque la conosca può entrare.
                </p>
              </div>
            ) : (
              <div className="h-20 animate-pulse rounded-xl bg-slate-100" />
            )}
          </Panel>

          <Panel title="Privacy e GDPR" icon={ShieldCheck}>
            <p className="text-xs leading-relaxed text-slate-600">
              Esporta in qualsiasi momento contatti, trattative e registro attività (Reg. UE 2016/679). La cancellazione di un singolo contatto è nella sua scheda.
            </p>
            <button
              onClick={() => window.open('/api/gdpr/export', '_blank')}
              className="mt-3 inline-flex items-center gap-2 rounded-xl bg-[#0B192C] px-4 py-2.5 text-xs font-bold text-white hover:bg-teal-700"
            >
              <Download className="h-4 w-4" /> Esporta i dati (JSON)
            </button>
          </Panel>

          <Panel title="Dati e aggiornamenti" icon={Database}>
            <div className="space-y-2">
              <Link href="/fonti" className="flex items-center gap-2.5 rounded-xl bg-slate-50 px-3 py-2.5 text-xs font-bold text-slate-700 hover:bg-teal-50 hover:text-teal-800">
                <CalendarClock className="h-4 w-4 text-teal-600" /> Aggiornamento automatico e fonti
              </Link>
              <Link href="/monitoraggio-fonti" className="flex items-center gap-2.5 rounded-xl bg-slate-50 px-3 py-2.5 text-xs font-bold text-slate-700 hover:bg-teal-50 hover:text-teal-800">
                <Plug className="h-4 w-4 text-teal-600" /> Monitoraggio delle fonti esterne
              </Link>
            </div>
          </Panel>
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <TelegramPanel />
          <EmailPanel />
        </div>

        <NotificationPrefsPanel />

        <Panel title="Telefono" icon={Smartphone}>
          <PhoneBridgeSetting />
        </Panel>

        <Panel title="Servizi collegabili" icon={Plug}>
          <p className="mb-3 text-xs text-slate-500">Si attivano impostando le variabili d’ambiente sul server (Coolify) e riavviando l’applicazione.</p>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {INTEGRATIONS.map((i) => (
              <div key={i.key} className="rounded-xl border border-slate-100 bg-slate-50 p-3">
                <p className="text-sm font-bold text-[#0B192C]">{i.label}</p>
                <p className="mt-0.5 text-[11px] text-slate-500">{i.desc}</p>
                <code className="mt-2 inline-block rounded-md bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 ring-1 ring-slate-200">{i.key}</code>
              </div>
            ))}
          </div>
        </Panel>

        <Panel title={`Zone e comuni (${locations.length})`} icon={MapPin}>
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-bold">
                {(['QUARTIERE', 'COMUNE'] as const).map((t) => (
                  <button
                    key={t}
                    onClick={() => setZoneType(t)}
                    className={`rounded-lg px-3 py-1.5 ${zoneType === t ? 'bg-white text-teal-700 shadow-sm' : 'text-slate-500'}`}
                  >
                    {t === 'QUARTIERE' ? 'Zone di Roma' : 'Comuni'} {counts[t]}
                  </button>
                ))}
              </div>
              <div className="relative w-full sm:w-56">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input value={zoneQuery} onChange={(e) => setZoneQuery(e.target.value)} placeholder="Cerca nome, municipio o CAP…" className={`${inputCls} py-2 pl-9`} />
              </div>
            </div>
            <form onSubmit={addZone} className="flex flex-wrap gap-2">
              <input required value={zoneName} onChange={(e) => setZoneName(e.target.value)} placeholder="Nuova zona di Roma" className={`${inputCls.replace('w-full ', '')} w-44 py-2`} />
              <input value={zoneMunicipio} onChange={(e) => setZoneMunicipio(e.target.value)} placeholder="Municipio (es. Municipio XII)" className={`${inputCls.replace('w-full ', '')} w-52 py-2`} />
              <button type="submit" className="inline-flex items-center gap-1 rounded-xl bg-teal-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-teal-700">
                <Plus className="h-3.5 w-3.5" /> Aggiungi
              </button>
            </form>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6">
            {shown.map((l) => (
              <Link
                key={l.id}
                href={l.type === 'COMUNE' ? `/ricerca?comune=${encodeURIComponent(l.name)}` : `/ricerca?quartiere=${encodeURIComponent(l.name)}`}
                className="group rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 transition hover:border-teal-400 hover:bg-white"
              >
                <p className="truncate text-xs font-bold text-[#0B192C] group-hover:text-teal-700">
                  {l.toponymCode && <span className="mr-1 font-mono text-[10px] font-semibold text-slate-400">{l.toponymCode}</span>}
                  {l.name}
                </p>
                <p className="truncate text-[10px] text-slate-500">
                  {l.municipio || (l.type === 'COMUNE' ? 'Comune' : 'Zona')} · <span className="font-semibold tabular-nums">{l._count.properties}</span> immobili
                </p>
                {l.postalCodes?.length > 0 && (
                  <p className="truncate text-[10px] tabular-nums text-teal-700" title={`CAP: ${l.postalCodes.join(', ')}`}>
                    CAP {l.postalCodes.join(' · ')}
                  </p>
                )}
              </Link>
            ))}
          </div>
          {shown.length === 0 && <p className="mt-4 text-center text-xs text-slate-500">Nessuna zona trovata.</p>}
          {zoneType === 'QUARTIERE' && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-[11px] text-slate-500">
              <span>Zone toponomastiche di Roma Capitale (rioni, quartieri, suburbi, zone dell’Agro) e CAP: © OpenStreetMap contributors, ODbL.</span>
              {user?.role === 'ADMIN' && (
                <button onClick={importZones} disabled={importingZones} className="rounded-lg border border-slate-200 px-3 py-1.5 font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
                  {importingZones ? 'Aggiornamento…' : 'Aggiorna zone e CAP'}
                </button>
              )}
            </div>
          )}
        </Panel>
      </div>
    </AppShell>
  );
}
