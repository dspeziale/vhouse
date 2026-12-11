import { Gavel, Hourglass } from 'lucide-react';
import { AUCTION_LABEL, splitAuctionTitle, type AuctionKind } from '@/lib/auction-title';

/** Badge delle aste: "Asta" (ambra, martelletto) e "Pre-asta" (arancio, clessidra). */
export function AuctionBadge({ kind, className = '' }: { kind: AuctionKind; className?: string }) {
  const Icon = kind === 'ASTA' ? Gavel : Hourglass;
  return (
    <span
      className={`vh-keep mr-1.5 inline-flex shrink-0 translate-y-[-1px] items-center gap-1 rounded-md px-1.5 py-0.5 align-middle text-[10px] font-extrabold uppercase leading-none tracking-wide ${
        kind === 'ASTA' ? 'bg-amber-400 text-amber-950' : 'bg-orange-500 text-white'
      } ${className}`}
      title={kind === 'ASTA' ? 'Asta giudiziaria' : 'Pre-asta: prima dell’asta, saldo e stralcio'}
    >
      <Icon className="h-3 w-3" />
      {AUCTION_LABEL[kind]}
    </span>
  );
}

/** Titolo di un immobile: il prefisso [ASTA] / [PREASTA] diventa un badge davanti al testo. */
export default function PropertyTitle({ title, max, badgeClassName }: { title: string | null | undefined; max?: number; badgeClassName?: string }) {
  const { kind, title: t } = splitAuctionTitle(title);
  return (
    <>
      {kind && <AuctionBadge kind={kind} className={badgeClassName} />}
      {max ? t.slice(0, max) : t}
    </>
  );
}
