import { CheckCircle2, MinusCircle, Undo2, XCircle } from 'lucide-react';
import { exitLabel, type ExitOutcome, type ExitReason } from '@/lib/exit-labels';

/** Immobile ritirato: venduto o non venduto, e perché. */
export default function ExitOutcomeCard({
  outcome,
  score,
  reasons,
  removedAt,
  days,
  contract,
}: {
  outcome: ExitOutcome;
  score: number | null;
  reasons: ExitReason[];
  removedAt?: string | null;
  days?: number;
  contract?: string | null;
}) {
  const ex = exitLabel(outcome, contract);
  const rent = contract === 'AFFITTO';
  const sold = outcome === 'VENDUTO' || outcome === 'PROBABILE_VENDUTO';
  return (
    <section className="glass rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-center gap-2">
        <Undo2 className="h-4 w-4 text-slate-500" />
        <h3 className="text-sm font-bold text-[#0B192C]">Uscito dal mercato</h3>
        <span className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${ex.tone}`}>{ex.label}</span>
        {outcome !== 'VENDUTO' && score != null && <span className="text-[11px] text-slate-500">probabilità {rent ? 'di affitto' : 'di vendita'} {score}%</span>}
      </div>
      <p className="mt-1 text-xs text-slate-500">
        {removedAt ? `Ritirato il ${new Date(removedAt).toLocaleDateString('it-IT')}` : 'Ritirato'}
        {days != null ? ` dopo ${days} giorni online` : ''}.{' '}
        {rent
          ? sold
            ? 'Ecco perché si è affittato: canone e tempi giusti per la zona.'
            : outcome === 'PROBABILE_INVENDUTO'
              ? 'Il proprietario probabilmente non è riuscito ad affittare: è un contatto da prendere, con un canone giusto.'
              : 'I segnali non bastano per dire se si è affittato.'
          : sold
            ? 'Ecco perché si è venduto: argomenti da usare con i proprietari della zona.'
            : outcome === 'PROBABILE_INVENDUTO'
              ? 'Il proprietario probabilmente non è riuscito a vendere: è un contatto da prendere, con un prezzo giusto.'
              : 'I segnali non bastano per dire se si è venduto.'}
      </p>
      <ul className="mt-2 space-y-1">
        {reasons.map((r) => (
          <li key={r.text} className="flex items-start gap-1.5 text-xs text-slate-700">
            {r.sign > 0 ? (
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
            ) : r.sign < 0 ? (
              <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-500" />
            ) : (
              <MinusCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
            )}
            {r.text}
          </li>
        ))}
      </ul>
      {outcome !== 'VENDUTO' && (
        <p className="mt-2 text-[10px] text-slate-400">Stima a regole: diventa certa quando arriva l’atto di vendita abbinato o la scritta “venduto”.</p>
      )}
    </section>
  );
}
