'use client';

import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, MessageCircle } from 'lucide-react';
import { Modal, inputCls, primaryBtn, secondaryBtn } from '@/components/crm/ui';
import { intlPhone, isMobilePhone, waHref } from '@/lib/phone-links';

interface Recipient {
  id: string;
  firstName: string;
  lastName: string;
  phone: string;
}

/** il più grande gruppo che ha senso scrivere a mano, uno per uno */
const MAX = 300;

/**
 * Stesso messaggio a un gruppo di contatti (quelli dei filtri della rubrica), dal WhatsApp del telefono:
 * per ogni contatto si apre la chat con il testo già scritto e si tocca Invia. Nessun invio automatico,
 * così Meta non lo tratta come spam; {nome} diventa il nome del contatto.
 */
export default function WhatsAppGroupModal({ filterParams, onClose }: { filterParams: string; onClose: () => void }) {
  const [list, setList] = useState<Recipient[] | null>(null);
  const [skipped, setSkipped] = useState(0);
  const [more, setMore] = useState(false);
  const [text, setText] = useState('Buongiorno {nome}, ');
  const [sent, setSent] = useState<Set<string>>(new Set());
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const out: Recipient[] = [];
      const seen = new Set<string>();
      let noMobile = 0;
      for (let page = 1; page <= 20; page++) {
        const r = await fetch(`/api/contacts?${filterParams}&page=${page}&pageSize=100`).catch(() => null);
        const d = r?.ok ? await r.json() : null;
        if (!d) {
          if (!cancelled) setError('Elenco dei contatti non disponibile: riprova.');
          return;
        }
        for (const c of (d.contacts || []) as (Recipient & { phone: string | null })[]) {
          if (!c.phone || !isMobilePhone(c.phone)) {
            noMobile++;
            continue;
          }
          const k = intlPhone(c.phone);
          if (seen.has(k)) continue;
          seen.add(k);
          out.push({ id: c.id, firstName: c.firstName, lastName: c.lastName, phone: c.phone });
        }
        if (out.length >= MAX || page * 100 >= (d.total || 0)) {
          if (!cancelled) setMore(out.length >= MAX && page * 100 < (d.total || 0));
          break;
        }
      }
      if (cancelled) return;
      setList(out.slice(0, MAX));
      setSkipped(noMobile);
    })();
    return () => {
      cancelled = true;
    };
  }, [filterParams]);

  const firstName = (r: Recipient) => (r.firstName && r.firstName !== '—' ? r.firstName.split(' ')[0] : '');
  const messageFor = (r: Recipient) => text.replace(/\{nome\}/gi, firstName(r)).replace(/\s+,/g, ',').trim();
  const next = useMemo(() => list?.find((r) => !sent.has(r.id)) ?? null, [list, sent]);

  const send = (r: Recipient) => {
    window.open(waHref(r.phone, messageFor(r)), '_blank', 'noopener');
    setSent((s) => new Set(s).add(r.id));
  };

  return (
    <Modal
      title="WhatsApp al gruppo"
      subtitle="Stesso messaggio ai contatti filtrati, dal WhatsApp del tuo telefono: per ognuno si apre la chat con il testo pronto e tocchi Invia."
      onClose={onClose}
      footer={
        <>
          <button onClick={onClose} className={secondaryBtn}>
            Chiudi
          </button>
          {next && (
            <button onClick={() => send(next)} disabled={!text.trim()} className={primaryBtn}>
              <MessageCircle className="h-4 w-4" /> Apri il prossimo ({firstName(next) || intlPhone(next.phone)})
            </button>
          )}
        </>
      }
    >
      <div className="space-y-3 text-sm">
        <label className="block">
          <span className="text-xs font-bold text-slate-700">Messaggio</span>
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={5} className={`${inputCls} mt-1`} />
          <span className="mt-1 block text-[11px] text-slate-500">
            Scrivi {'{nome}'} dove vuoi il nome del contatto. Un messaggio personale, con il nome, viene letto di più e segnalato di meno.
          </span>
        </label>

        {error && <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">{error}</p>}
        {!list && !error && <p className="text-xs text-slate-500">Carico i contatti…</p>}
        {list && (
          <>
            <p className="text-xs text-slate-600">
              <b className="text-[#0B192C]">{list.length}</b> contatti con cellulare · inviati <b className="text-emerald-700">{sent.size}</b>
              {skipped > 0 && <> · {skipped} senza cellulare esclusi</>}
              {more && <> · solo i primi {MAX}: restringi i filtri per gli altri</>}
            </p>
            <ul className="max-h-64 divide-y divide-slate-100 overflow-auto rounded-xl border border-slate-100">
              {list.map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
                  <span className="min-w-0 truncate">
                    <b className="text-[#0B192C]">{[r.firstName, r.lastName].filter((x) => x && x !== '—').join(' ') || '—'}</b>{' '}
                    <span className="tabular-nums text-slate-500">{intlPhone(r.phone)}</span>
                  </span>
                  {sent.has(r.id) ? (
                    <span className="inline-flex items-center gap-1 font-bold text-emerald-700">
                      <CheckCircle2 className="h-3.5 w-3.5" /> aperto
                    </span>
                  ) : (
                    <button onClick={() => send(r)} disabled={!text.trim()} className="rounded-lg bg-emerald-600 px-2.5 py-1 font-bold text-white hover:bg-emerald-700 disabled:opacity-50">
                      Invia
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
        <p className="rounded-xl bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
          Per non avere problemi con Meta: usa WhatsApp Business con un numero dedicato al lavoro, scrivi solo a chi ti conosce o ti ha lasciato il numero, e
          non più di qualche decina di messaggi al giorno. Se molti ti bloccano o segnalano, WhatsApp può limitare il numero.
        </p>
      </div>
    </Modal>
  );
}
