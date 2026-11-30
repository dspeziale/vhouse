'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Building2,
  Lock,
  Mail,
  ArrowRight,
  ShieldCheck,
  Radar,
  MapPin,
  Layers,
} from 'lucide-react';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Accesso negato');
        setLoading(false);
        return;
      }
      router.push('/');
      router.refresh();
    } catch {
      setError('Errore di rete');
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex bg-[#060D1A]">
      {/* Left Hero */}
      <div className="relative hidden lg:flex lg:w-[54%] flex-col justify-between p-12 text-white overflow-hidden">
        <div className="pointer-events-none absolute -top-24 -left-24 h-96 w-96 rounded-full bg-teal-500/20 blur-3xl" />
        <div className="pointer-events-none absolute bottom-10 right-10 h-80 w-80 rounded-full bg-sky-500/10 blur-3xl" />

        <div className="relative flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-teal-400 to-teal-600 shadow-lg shadow-teal-500/25">
            <Building2 className="h-6 w-6 text-white" />
          </div>
          <div>
            <p className="text-[11px] font-bold tracking-[0.22em] text-teal-400">vHOUSE</p>
            <p className="text-lg font-extrabold tracking-wide">ROMA REAL ESTATE INTELLIGENCE</p>
          </div>
        </div>

        <div className="relative max-w-lg space-y-6">
          <div className="inline-flex items-center gap-2 rounded-full border border-teal-500/30 bg-teal-500/10 px-3.5 py-1 text-xs font-semibold text-teal-300">
            <Radar className="h-3.5 w-3.5" /> PropTech Workspace • Roma &amp; Provincia
          </div>
          <h1 className="text-4xl font-extrabold leading-[1.15] tracking-tight">
            Trova le migliori opportunità immobiliari prima del mercato.
          </h1>
          <p className="text-sm text-slate-300 leading-relaxed">
            Opportunity Radar trasparente, List Stacking, Power Dialer per acquisizione
            incarichi, Mappa interattiva e doppio CRM Venditori/Acquirenti in un unico
            ambiente privato.
          </p>

          <div className="grid grid-cols-3 gap-3 pt-2">
            <div className="rounded-xl border border-white/10 bg-white/5 p-3.5 backdrop-blur-xs">
              <Radar className="h-4 w-4 text-teal-400 mb-1.5" />
              <p className="text-xs font-bold">Opportunity Score</p>
              <p className="text-[11px] text-slate-400">Analisi 0–100 comparativa</p>
            </div>
            <div className="rounded-xl border border-white/10 bg-white/5 p-3.5 backdrop-blur-xs">
              <Layers className="h-4 w-4 text-teal-400 mb-1.5" />
              <p className="text-xs font-bold">List Stacking</p>
              <p className="text-[11px] text-slate-400">Segnali &amp; Power Dialer</p>
            </div>
            <div className="rounded-xl border border-white/10 bg-white/5 p-3.5 backdrop-blur-xs">
              <MapPin className="h-4 w-4 text-teal-400 mb-1.5" />
              <p className="text-xs font-bold">31 Zone Roma</p>
              <p className="text-[11px] text-slate-400">Mappa &amp; Market Intel</p>
            </div>
          </div>
        </div>

        <div className="relative flex items-center gap-2 text-xs text-slate-400">
          <ShieldCheck className="h-4 w-4 text-teal-400" />
          <span>Accesso riservato • Sessioni JWT cifrate • Conformità GDPR</span>
        </div>
      </div>

      {/* Right Login Form */}
      <div className="flex-1 flex items-center justify-center p-6 bg-[#F4F7FA]">
        <div className="w-full max-w-md rounded-3xl bg-white p-8 shadow-xl shadow-slate-900/5 border border-slate-200/80">
          <div className="mb-7">
            <span className="inline-block rounded-full bg-teal-50 px-3 py-1 text-[11px] font-bold text-teal-700 mb-2">
              Area Riservata
            </span>
            <h2 className="text-2xl font-extrabold tracking-tight text-[#0B192C]">
              Accedi a vHouse
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Inserisci le credenziali di agente o amministratore.
            </p>
          </div>

          {error && (
            <div className="mb-4 rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Email aziendale
              </label>
              <div className="relative">
                <Mail className="absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="agente@romarealestate.it"
                  className="w-full rounded-xl border border-slate-300 bg-slate-50/50 pl-10 pr-3 py-2.5 text-sm focus:border-teal-600 focus:bg-white focus:outline-none transition"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-slate-300 bg-slate-50/50 pl-10 pr-3 py-2.5 text-sm focus:border-teal-600 focus:bg-white focus:outline-none transition"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#0B192C] to-[#132844] px-4 py-3 text-sm font-bold text-white shadow-lg shadow-slate-900/15 hover:brightness-110 disabled:opacity-50 transition"
            >
              {loading ? 'Accesso in corso...' : 'Entra nel Workspace'}
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          <div className="mt-6 rounded-2xl border border-slate-200 bg-slate-50 p-4">
            <p className="text-[11px] font-bold text-slate-600 mb-2">
              Accesso rapido configurato:
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  setEmail('admin@romarealestate.it');
                  setPassword('RomaAdmin2026!');
                }}
                className="rounded-lg bg-white border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-teal-600 hover:text-teal-700 transition"
              >
                Compila Admin
              </button>
              <button
                type="button"
                onClick={() => {
                  setEmail('agente@romarealestate.it');
                  setPassword('RomaAgente2026!');
                }}
                className="rounded-lg bg-white border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-teal-600 hover:text-teal-700 transition"
              >
                Compila Agente
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
