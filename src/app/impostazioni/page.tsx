'use client';

import { useEffect, useState } from 'react';
import AppShell from '@/components/AppShell';
import { Download, MapPin, Plus, ShieldCheck, Users } from 'lucide-react';

interface LocationItem {
  id: string;
  name: string;
  type: string;
  municipio: string | null;
  _count: { properties: number };
}

export default function ImpostazioniPage() {
  const [locations, setLocations] = useState<LocationItem[]>([]);
  const [zoneName, setZoneName] = useState('');
  const [zoneMunicipio, setZoneMunicipio] = useState('Municipio I');
  const [msg, setMsg] = useState<string | null>(null);

  async function load() {
    const res = await fetch('/api/locations');
    if (res.ok) {
      const d = await res.json();
      setLocations(d.locations || []);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function addZone(e: React.FormEvent) {
    e.preventDefault();
    if (!zoneName.trim()) return;
    const res = await fetch('/api/locations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: zoneName,
        type: 'QUARTIERE',
        municipality: 'Roma',
        municipio: zoneMunicipio,
      }),
    });
    if (res.ok) {
      setZoneName('');
      setMsg('Nuova zona aggiunta al database geografico.');
      load();
    }
  }

  function downloadGdprExport() {
    window.open('/api/gdpr/export', '_blank');
  }

  return (
    <AppShell
      title="Impostazioni, Zone & Conformità GDPR"
      subtitle="Gestione quartieri di Roma, esportazione dati GDPR e configurazione ambiente"
    >
      <div className="space-y-6">
        {msg && (
          <div className="rounded-xl border border-teal-200 bg-teal-50 px-4 py-2.5 text-xs text-teal-900">
            {msg}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
            <h3 className="text-sm font-bold text-[#0B192C] flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-teal-600" /> Sicurezza &amp; Privacy GDPR
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              In conformità al Regolamento UE 2016/679 (GDPR), puoi esportare in qualsiasi momento
              i dati CRM, le trattative e i log delle attività registrati nel sistema. La
              cancellazione definitiva dei singoli contatti è disponibile in ogni scheda cliente.
            </p>
            <button
              onClick={downloadGdprExport}
              className="inline-flex items-center gap-2 rounded-lg bg-[#0B192C] px-4 py-2 text-xs font-semibold text-white hover:bg-[#132844]"
            >
              <Download className="h-4 w-4" /> Esporta dati GDPR (JSON)
            </button>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
            <h3 className="text-sm font-bold text-[#0B192C] flex items-center gap-2">
              <Users className="h-4 w-4 text-teal-600" /> Integrazioni Opzionali (.env)
            </h3>
            <ul className="text-xs text-slate-600 space-y-1.5">
              <li>
                • <code>GEMINI_API_KEY</code>: Abilita sintesi AI avanzata su schede immobile e
                AI Assistant.
              </li>
              <li>
                • <code>FEED_XML_URL</code>: Collega un feed JSON/XML autorizzato di agenzia o
                costruttore.
              </li>
              <li>
                • <code>SMTP_HOST / SMTP_USER / SMTP_PASS</code>: Abilita invio email per gli alert.
              </li>
            </ul>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-sm font-bold text-[#0B192C] flex items-center gap-2">
              <MapPin className="h-4 w-4 text-teal-600" /> Zone, Quartieri e Comuni Censiti (
              {locations.length})
            </h3>

            <form onSubmit={addZone} className="flex gap-2">
              <input
                required
                placeholder="Nuovo quartiere / zona..."
                value={zoneName}
                onChange={(e) => setZoneName(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
              />
              <input
                placeholder="Municipio"
                value={zoneMunicipio}
                onChange={(e) => setZoneMunicipio(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs w-32"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1 rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-700"
              >
                <Plus className="h-3.5 w-3.5" /> Aggiungi
              </button>
            </form>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2">
            {locations.map((l) => (
              <div
                key={l.id}
                className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
              >
                <p className="font-bold text-[#0B192C] truncate">{l.name}</p>
                <p className="text-[10px] text-slate-500">
                  {l.municipio || l.type} • {l._count.properties} imm.
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
