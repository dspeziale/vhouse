import RefreshIndicator from './RefreshIndicator';

/** Piè di pagina: copyright a sinistra, caricamento in corso al centro, versione dell'app a destra (da package.json). */
export default function AppFooter({ dark = false }: { dark?: boolean }) {
  const version = process.env.NEXT_PUBLIC_APP_VERSION || '0.0.0';
  return (
    <footer
      className={`flex items-center justify-between gap-3 px-4 py-3 text-[11px] lg:px-8 ${
        dark ? 'text-slate-400' : 'border-t border-slate-200/80 bg-white/60 text-slate-500'
      }`}
    >
      <span className="shrink-0">&copy; 2026 DS Consulting</span>
      {!dark && <RefreshIndicator />}
      <span className="shrink-0 tabular-nums" title="Versione dell'applicazione">
        v{version}
      </span>
    </footer>
  );
}
