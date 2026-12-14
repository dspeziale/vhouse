'use client';

import { useEffect, useState } from 'react';
import { MessageCircle, Monitor, Phone, Smartphone, X } from 'lucide-react';

const PREF = 'vhouse.phoneBridge';

/** Sul computer i link tel: e WhatsApp passano dal QR (salvo scelta diversa); sul telefono vanno diretti. */
export function phoneBridgeEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  if (localStorage.getItem(PREF) === 'off') return false;
  // telefono o tablet: Telefono e WhatsApp sono già lì
  return !window.matchMedia('(pointer: coarse)').matches;
}

export function setPhoneBridge(on: boolean) {
  localStorage.setItem(PREF, on ? 'on' : 'off');
}

interface Target {
  kind: 'tel' | 'wa';
  /** link da aprire sul telefono: tel:+39… o https://wa.me/39… */
  href: string;
  number: string;
}

/** Numero dal link, sempre con il prefisso: dal QR il telefono lo compone così com'è. */
function targetOf(href: string): Target | null {
  if (/^tel:/i.test(href)) {
    let d = decodeURIComponent(href.slice(4)).replace(/[^\d+]/g, '');
    if (d.startsWith('00')) d = '+' + d.slice(2);
    if (!d.startsWith('+')) d = '+39' + d;
    if (d.length < 8) return null;
    return { kind: 'tel', href: `tel:${d}`, number: d };
  }
  const m = /^https?:\/\/(?:wa\.me|api\.whatsapp\.com\/send\?phone=)\/?(\d{6,})/i.exec(href);
  if (m) {
    const d = m[1].length <= 10 && !m[1].startsWith('39') ? '39' + m[1] : m[1];
    return { kind: 'wa', href: `https://wa.me/${d}`, number: '+' + d };
  }
  return null;
}

/** "+393331234567" → "+39 333 123 4567" */
const pretty = (n: string) => (n.startsWith('+39') ? `+39 ${n.slice(3).replace(/^(\d{3})(\d{3})(\d+)$/, '$1 $2 $3')}` : n);

/**
 * Telefono come "dialer": dal computer, clic su Chiama o WhatsApp → QR da inquadrare con la fotocamera dell'iPhone,
 * che apre la chiamata (app Telefono) o la chat WhatsApp sul telefono. Niente FaceTime, niente WhatsApp Web.
 */
export default function PhoneBridge() {
  const [target, setTarget] = useState<Target | null>(null);
  const [qr, setQr] = useState('');

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as HTMLElement | null)?.closest('a[href]') as HTMLAnchorElement | null;
      if (!a || a.dataset.direct === '1') return;
      const t = targetOf(a.getAttribute('href') || '');
      if (!t || !phoneBridgeEnabled()) return;
      e.preventDefault();
      setTarget(t);
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, []);

  useEffect(() => {
    if (!target) return;
    let alive = true;
    import('qrcode')
      .then((QR) => QR.toDataURL(target.href, { margin: 1, width: 260, errorCorrectionLevel: 'M' }))
      .then((url) => alive && setQr(url))
      .catch(() => alive && setQr(''));
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setTarget(null);
    window.addEventListener('keydown', onKey);
    return () => {
      alive = false;
      setQr('');
      window.removeEventListener('keydown', onKey);
    };
  }, [target]);

  if (!target) return null;
  const wa = target.kind === 'wa';
  return (
    <div className="fixed inset-0 z-[3000] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm" onClick={() => setTarget(null)}>
      <div className="w-full max-w-sm rounded-3xl bg-white p-5 text-center shadow-2xl" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <div className="flex items-start justify-between gap-3 text-left">
          <div>
            <p className={`text-[11px] font-bold uppercase tracking-wide ${wa ? 'text-emerald-600' : 'text-teal-600'}`}>
              {wa ? 'WhatsApp dal tuo telefono' : 'Chiama dal tuo telefono'}
            </p>
            <p className="mt-0.5 text-2xl font-black tabular-nums text-[#0B192C]">{pretty(target.number)}</p>
          </div>
          <button onClick={() => setTarget(null)} className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Chiudi">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="mx-auto mt-3 flex h-[260px] w-[260px] items-center justify-center rounded-2xl bg-slate-50">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {qr ? <img src={qr} alt={`QR per ${wa ? 'WhatsApp' : 'chiamare'} ${target.number}`} width={260} height={260} /> : <span className="text-xs text-slate-400">…</span>}
        </div>
        <p className="mt-3 flex items-center justify-center gap-1.5 text-xs text-slate-600">
          <Smartphone className="h-4 w-4 shrink-0" />
          Inquadra con la fotocamera dell’iPhone e tocca {wa ? '“Apri in WhatsApp”' : 'il numero per chiamare'}.
        </p>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => void navigator.clipboard?.writeText(target.number)}
            className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50"
          >
            Copia numero
          </button>
          <a
            href={target.href}
            data-direct="1"
            target={wa ? '_blank' : undefined}
            rel="noreferrer"
            onClick={() => setTarget(null)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50"
          >
            {wa ? <MessageCircle className="h-3.5 w-3.5" /> : <Phone className="h-3.5 w-3.5" />}
            <Monitor className="h-3.5 w-3.5" /> Da questo computer
          </a>
        </div>
        <button
          onClick={() => {
            setPhoneBridge(false);
            setTarget(null);
          }}
          className="mt-3 text-[11px] text-slate-400 underline-offset-2 hover:text-slate-600 hover:underline"
        >
          Su questo computer apri sempre direttamente (senza QR)
        </button>
      </div>
    </div>
  );
}

/** Impostazione: chiamate e WhatsApp dal telefono tramite QR (solo su questo computer). */
export function PhoneBridgeSetting() {
  const [on, setOn] = useState<boolean | null>(null);
  useEffect(() => {
    // dopo il montaggio: localStorage esiste solo nel browser
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setOn(localStorage.getItem(PREF) !== 'off');
  }, []);
  if (on === null) return null;
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-xl bg-slate-50 p-3 text-sm">
      <input
        type="checkbox"
        className="mt-0.5 h-4 w-4 accent-teal-600"
        checked={on}
        onChange={(e) => {
          setPhoneBridge(e.target.checked);
          setOn(e.target.checked);
        }}
      />
      <span>
        <b className="text-[#0B192C]">Chiama e scrivi su WhatsApp dal telefono</b>
        <span className="mt-0.5 block text-xs text-slate-600">
          Su questo computer, “Chiama” e “WhatsApp” mostrano un QR: lo inquadri con l’iPhone e la chiamata o la chat partono dal telefono (niente FaceTime né
          WhatsApp Web). Sul telefono i pulsanti aprono direttamente Telefono e WhatsApp.
        </span>
      </span>
    </label>
  );
}
