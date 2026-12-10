'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Bot, Send, X, Sparkles, ArrowUpRight } from 'lucide-react';

interface MatchedItem {
  label: string;
  href: string;
  meta: string;
}

interface Message {
  role: 'user' | 'assistant';
  text: string;
  items?: MatchedItem[];
}

const SAMPLE_QUESTIONS = [
  'Quali sono le migliori opportunità a Roma sotto i 250.000 euro?',
  'Quali immobili hanno subito un ribasso?',
  'Quali sono le zone più economiche?',
  'Quanto costa mediamente un trilocale a Monteverde?',
  'Quali appuntamenti ho in programma?',
  'Quali contatti devo ricontattare?',
];

export default function AiAssistantDrawer({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<Message[]>([
    {
      role: 'assistant',
      text: 'Ciao! Sono l’Assistente AI di ROMA REAL ESTATE INTELLIGENCE. Interrogo direttamente il database reale per rispondere su opportunità, ribassi, zone di Roma, contatti e appuntamenti.',
    },
  ]);

  if (!open) return null;

  async function ask(questionText?: string) {
    const q = (questionText ?? input).trim();
    if (!q || loading) return;
    if (!questionText) setInput('');
    setMessages((prev) => [...prev, { role: 'user', text: q }]);
    setLoading(true);
    try {
      const res = await fetch('/api/ai/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: q }),
      });
      const data = await res.json();
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: data.answer || data.error || 'Nessuna risposta disponibile.',
          items: data.items,
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', text: 'Errore di connessione con il servizio AI.' },
      ]);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/40 backdrop-blur-xs" onClick={onClose}>
      <div className="flex h-full w-full max-w-md flex-col bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="vh-hero relative flex items-center justify-between overflow-hidden bg-[#0B192C] px-5 py-5 text-white">
          <div className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-teal-500/30 blur-3xl" />
          <div className="relative flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-500 shadow-lg shadow-teal-500/30">
              <Bot className="h-4 w-4 text-white" />
            </div>
            <div>
              <h2 className="text-base font-extrabold tracking-tight">Assistente AI</h2>
              <p className="text-[11px] text-slate-300">Risponde solo con i dati del database</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="relative rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white"
            aria-label="Chiudi assistente"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="border-b border-slate-100 bg-slate-50 px-4 py-2.5">
          <p className="mb-1.5 flex items-center gap-1 text-[11px] font-medium text-slate-500">
            <Sparkles className="h-3 w-3 text-teal-600" /> Domande rapide
          </p>
          <div className="flex flex-wrap gap-1.5">
            {SAMPLE_QUESTIONS.slice(0, 4).map((q) => (
              <button
                key={q}
                onClick={() => ask(q)}
                className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-left text-[11px] font-semibold text-slate-700 hover:border-teal-600 hover:text-teal-700 transition"
              >
                {q}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {messages.map((m, idx) => (
            <div
              key={idx}
              className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
            >
              <div
                className={`max-w-[90%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed whitespace-pre-line ${
                  m.role === 'user'
                    ? 'rounded-br-md bg-teal-600 text-white'
                    : 'rounded-bl-md bg-slate-100 text-slate-800'
                }`}
              >
                {m.text}
              </div>
              {m.items && m.items.length > 0 && (
                <div className="mt-2 w-[90%] space-y-1.5">
                  {m.items.map((item, i) => (
                    <Link
                      key={i}
                      href={item.href}
                      onClick={onClose}
                      className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs hover:border-teal-500 hover:bg-teal-50/40 transition"
                    >
                      <div className="min-w-0 pr-2">
                        <p className="font-medium text-slate-900 truncate">{item.label}</p>
                        <p className="text-[11px] text-slate-500 truncate">{item.meta}</p>
                      </div>
                      <ArrowUpRight className="h-4 w-4 shrink-0 text-teal-600" />
                    </Link>
                  ))}
                </div>
              )}
            </div>
          ))}
          {loading && (
            <div className="text-xs text-slate-500 animate-pulse">
              Analisi del database in corso...
            </div>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            ask();
          }}
          className="border-t border-slate-200 p-3 flex items-center gap-2 bg-white"
        >
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Fai una domanda su immobili, zone o CRM..."
            className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm focus:border-teal-600 focus:bg-white focus:outline-none"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="rounded-xl bg-teal-600 p-3 text-white hover:bg-teal-700 disabled:opacity-50"
          >
            <Send className="h-4 w-4" />
          </button>
        </form>
      </div>
    </div>
  );
}
