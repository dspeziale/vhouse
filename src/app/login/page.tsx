'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Building2, Lock, Mail, ArrowRight, ShieldCheck } from 'lucide-react';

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
    <div className="min-h-screen flex bg-[#0B192C]">
      <div className="hidden lg:flex lg:w-1/2 flex-col justify-between p-12 text-white bg-gradient-to-br from-[#0B192C] via-[#102542] to-[#0D9488]/30">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-teal-600">
            <Building2 className="h-6 w-6 text-white" />
          </div>
          <div>
            <p className="text-xs font-bold tracking-widest text-teal-400">ROMA</p>
            <p className="text-lg font-bold tracking-wide">REAL ESTATE INTELLIGENCE</p>
          </div>
        </div>

        <div className="max-w-md space-y-4">
          <h1 className="text-3xl font-bold leading-tight">
            Piattaforma privata di intelligence immobiliare per Roma e provincia.
          </h1>
          <p className="text-sm text-slate-300 leading-relaxed">
            Monitoraggio offerte autorizzate, Opportunity Radar con scoring trasparente,
            Market Intelligence per quartiere, Mappa interattiva e doppio CRM per
            acquisizione incarichi e gestione acquirenti.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs text-slate-400">
          <ShieldCheck className="h-4 w-4 text-teal-400" />
          <span>Accesso riservato • Sessioni cifrate • Conformità GDPR</span>
        </div>
      </div>

      <div className="flex-1 flex items-center justify-center p-6 bg-slate-50">
        <div className="w-full max-w-md rounded-2xl bg-white p-8 shadow-xl border border-slate-200">
          <div className="mb-6">
            <h2 className="text-2xl font-bold text-[#0B192C]">Accedi alla piattaforma</h2>
            <p className="mt-1 text-sm text-slate-500">
              Inserisci le tue credenziali di agente o amministratore.
            </p>
          </div>

          {error && (
            <div className="mb-4 rounded-lg bg-red-50 border border-red-200 px-3.5 py-2.5 text-sm text-red-700">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Email aziendale
              </label>
              <div className="relative">
                <Mail className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="agente@romarealestate.it"
                  className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full flex items-center justify-center gap-2 rounded-lg bg-[#0B192C] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#132844] disabled:opacity-50 transition"
            >
              {loading ? 'Accesso in corso...' : 'Entra nel Workspace'}
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
            <p className="text-xs font-semibold text-slate-700 mb-2">
              Accesso rapido ambiente iniziale (Demo):
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  setEmail('admin@romarealestate.it');
                  setPassword('RomaAdmin2026!');
                }}
                className="rounded-md bg-white border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-teal-600 hover:text-teal-700"
              >
                Compila Admin
              </button>
              <button
                type="button"
                onClick={() => {
                  setEmail('agente@romarealestate.it');
                  setPassword('RomaAgente2026!');
                }}
                className="rounded-md bg-white border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-teal-600 hover:text-teal-700"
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
