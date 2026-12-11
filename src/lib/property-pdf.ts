import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFImage, type PDFPage, type RGB } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import type { Valuation } from '@/lib/valuation';
import { POI_KIND, type StrPotential } from '@/lib/str-labels';
import { getOmiZone } from '@/lib/omi-zones';

import { plainTitle } from '@/lib/auction-title';
/**
 * Scheda immobile in PDF (A4), con l'impaginazione dei report di riferimento (frontespizio blu con riferimenti
 * e indice, capitoli numerati, riquadri di sintesi, tabelle con intestazione blu, piè di pagina riservato).
 * `client`: versione da dare al cliente, senza contatti, note interne, score e link ai portali.
 */
export interface PdfProperty {
  id: string;
  title: string;
  propertyType: string;
  contractType: string;
  status: string;
  price: number;
  surfaceSqm: number;
  pricePerSqm: number;
  rooms: number | null;
  bedrooms: number | null;
  bathrooms: number | null;
  floor: string | null;
  condition: string;
  energyClass: string | null;
  address: string | null;
  comune: string;
  provincia: string | null;
  municipio: string | null;
  quartiere: string | null;
  omiZone: string | null;
  description: string;
  images: string[];
  advertiserType: string;
  advertiserName: string | null;
  advertiserPhone: string | null;
  otherPhones: string | null;
  portal: string | null;
  latestScore: number | null;
  zoneDeviationPct: number | null;
  daysOnMarket: number;
  publishedAt: Date;
  privateNotes: string | null;
  auctionDate: Date | null;
  auctionBasePrice: number | null;
  auctionMinOffer: number | null;
  occupancy: string | null;
  features: {
    hasElevator: boolean;
    hasBalcony: boolean;
    hasTerrace: boolean;
    hasGarden: boolean;
    hasGarage: boolean;
    hasParking: boolean;
    hasCellar: boolean;
    heatingType: string | null;
    exposure: string | null;
  } | null;
  listings: { originalUrl: string | null; source: { name: string } }[];
  priceHistory: { price: number; changePct: number | null; recordedAt: Date; note: string | null }[];
  ownerContact: { firstName: string; lastName: string; phone: string | null; email: string | null } | null;
}

const TYPE: Record<string, string> = {
  APPARTAMENTO: 'Appartamento', ATTICO: 'Attico', VILLA: 'Villa', VILLINO: 'Villino', LOFT: 'Loft', UFFICIO: 'Ufficio',
  NEGOZIO: 'Negozio', STABILE: 'Stabile', TERRENO: 'Terreno', ALTRO: 'Altro',
};
const CONDITION: Record<string, string> = {
  NUOVA_COSTRUZIONE: 'Nuova costruzione', RISTRUTTURATO: 'Ristrutturato', OTTIMO: 'Ottimo stato', BUONO: 'Buono stato',
  ABITABILE: 'Abitabile', DA_RISTRUTTURARE: 'Da ristrutturare',
};
const STATUS: Record<string, string> = {
  ACTIVE: 'Sul mercato', PRICE_REDUCED: 'Prezzo ribassato', REMOVED: 'Ritirato', SOLD: 'Venduto', RENTED: 'Affittato', ARCHIVED: 'Archiviato',
};
const VERDICT: Record<string, string> = { ADATTO: 'Adatto a B&B / affitto breve', DA_VALUTARE: 'Affitto breve: da valutare', NON_ADATTO: 'Meglio affitto lungo' };

const hex = (h: string): RGB => rgb(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255);
const BLUE = hex('#0f3c79');
const BLUE_BAND = hex('#123f7c');
const INK = hex('#1e293b');
const DARK = hex('#0f172a');
const LABEL = hex('#505f73');
const MUTED = hex('#64748b');
const LINE = hex('#d9e0ea');
const ROW = hex('#f4f7fb');
const LIGHT1 = hex('#d2e6ff');
const LIGHT2 = hex('#bedcff');
const GREEN = hex('#047857');
const AMBER = hex('#d97706');
const RED = hex('#dc2626');
const WHITE = rgb(1, 1, 1);

const A4: [number, number] = [595.28, 841.89];
const M = 36;
const W = A4[0] - 2 * M;

const eur = (n: number | null | undefined) => (n == null ? '—' : `€ ${Math.round(n).toLocaleString('it-IT')}`);
const date = (d: Date | string | null | undefined) => (d ? new Date(d).toLocaleDateString('it-IT', { timeZone: 'Europe/Rome' }) : '—');
const dateTime = (d: Date) => d.toLocaleString('it-IT', { timeZone: 'Europe/Rome', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const pct = (n: number) => `${n > 0 ? '+' : ''}${n.toLocaleString('it-IT', { maximumFractionDigits: 1 })}%`;
const titleCase = (s: string) => s.replace(/`/g, '’').toLowerCase().replace(/(^|[\s\-/(])([a-zà-ù])/g, (_, a, b) => a + b.toUpperCase());

async function loadImage(doc: PDFDocument, url: string, seen: Set<string>): Promise<PDFImage | null> {
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 8000);
    const res = await fetch(url, { signal: ctrl.signal, headers: { 'User-Agent': 'Mozilla/5.0 (vHouse scheda PDF)' } }).finally(() => clearTimeout(t));
    if (!res.ok) return null;
    const buf = new Uint8Array(await res.arrayBuffer());
    if (buf.length < 500 || buf.length > 12_000_000) return null;
    // stessa foto pubblicata due volte (anche con indirizzi diversi): una sola
    const h = createHash('sha1').update(buf).digest('hex');
    if (seen.has(h)) return null;
    seen.add(h);
    // ridotta a 1200 px in JPEG (file leggero); WebP e AVIF convertiti. Senza sharp: JPEG e PNG così come sono
    try {
      const sharp = (await import('sharp')).default;
      const jpg = await sharp(buf).rotate().resize({ width: 1200, height: 1200, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 74, mozjpeg: true }).toBuffer();
      return await doc.embedJpg(jpg);
    } catch {
      if (buf[0] === 0xff && buf[1] === 0xd8) return await doc.embedJpg(buf);
      if (buf[0] === 0x89 && buf[1] === 0x50) return await doc.embedPng(buf);
      return null;
    }
  } catch {
    return null;
  }
}

type Opt = { f?: PDFFont; color?: RGB; x?: number; width?: number; gap?: number };

class Writer {
  page!: PDFPage;
  y = 0;
  pageNo = 0;
  private enc = new Map<string, boolean>();
  constructor(
    public doc: PDFDocument,
    public font: PDFFont,
    public bold: PDFFont,
    private headerLeft: string,
    private headerRight: string
  ) {}
  /** pagina interna: barra blu con titolo e data */
  newPage() {
    this.page = this.doc.addPage(A4);
    this.pageNo++;
    const h = 24;
    this.page.drawRectangle({ x: 0, y: A4[1] - h, width: A4[0], height: h, color: BLUE });
    this.text('vHOUSE', M, A4[1] - 15.5, 7.5, { f: this.bold, color: WHITE });
    const lw = this.bold.widthOfTextAtSize('vHOUSE  ', 7.5);
    const left = this.wrap(this.headerLeft, 7.5, W - lw - 120, this.bold)[0] ?? '';
    this.text(left, M + lw, A4[1] - 15.5, 7.5, { f: this.bold, color: WHITE });
    this.text(this.headerRight, A4[0] - M - this.font.widthOfTextAtSize(this.safe(this.headerRight), 7.5), A4[1] - 15.5, 7.5, { color: WHITE });
    this.y = A4[1] - h - 18;
  }
  ensure(h: number) {
    if (this.y - h < 52) this.newPage();
  }
  /** testo nei soli caratteri dei font standard (WinAnsi) */
  safe(s: string): string {
    let out = '';
    for (const ch of s.replace(/\r/g, '').replace(/\t/g, ' ')) {
      if (ch === '\n') {
        out += ch;
        continue;
      }
      let ok = this.enc.get(ch);
      if (ok === undefined) {
        try {
          this.font.encodeText(ch);
          ok = true;
        } catch {
          ok = false;
        }
        this.enc.set(ch, ok);
      }
      out += ok ? ch : ch === '→' ? '->' : ch === '≥' ? '>=' : ch === '≤' ? '<=' : ch === '≈' ? '~' : '';
    }
    return out;
  }
  wrap(text: string, size: number, width: number, f = this.font): string[] {
    const lines: string[] = [];
    for (const para of this.safe(text).split('\n')) {
      let line = '';
      for (const w of para.split(/ +/)) {
        const t = line ? `${line} ${w}` : w;
        if (f.widthOfTextAtSize(t, size) <= width) line = t;
        else {
          if (line) lines.push(line);
          let rest = w;
          while (f.widthOfTextAtSize(rest, size) > width && rest.length > 1) {
            let n = rest.length;
            while (n > 1 && f.widthOfTextAtSize(rest.slice(0, n), size) > width) n--;
            lines.push(rest.slice(0, n));
            rest = rest.slice(n);
          }
          line = rest;
        }
      }
      lines.push(line);
    }
    return lines;
  }
  text(s: string, x: number, y: number, size: number, opts: { f?: PDFFont; color?: RGB } = {}) {
    this.page.drawText(this.safe(s), { x, y, size, font: opts.f ?? this.font, color: opts.color ?? INK });
  }
  para(s: string, size = 8.8, opts: Opt = {}) {
    const lh = size * 1.45;
    for (const l of this.wrap(s, size, opts.width ?? W, opts.f)) {
      this.ensure(lh);
      this.text(l, opts.x ?? M, this.y - size, size, opts);
      this.y -= lh;
    }
    this.y -= opts.gap ?? 3;
  }
  bullets(items: string[], size = 8.6) {
    for (const it of items) {
      const lines = this.wrap(it, size, W - 12);
      lines.forEach((l, i) => {
        this.ensure(size * 1.5);
        if (i === 0) this.text('•', M + 2, this.y - size, size);
        this.text(l, M + 12, this.y - size, size);
        this.y -= size * 1.5;
      });
    }
    this.y -= 4;
  }
  /** "3. Titolo  conteggio" con la barra blu a sinistra */
  section(n: number, title: string, note?: string, minAfter = 44) {
    this.ensure(26 + minAfter);
    this.y -= 12;
    this.page.drawRectangle({ x: M, y: this.y - 14, width: 4, height: 14, color: BLUE });
    const t = `${n}. ${title}`;
    this.text(t, M + 12, this.y - 11.5, 11, { f: this.bold, color: BLUE });
    if (note) this.text(note, M + 12 + this.bold.widthOfTextAtSize(this.safe(t), 11) + 6, this.y - 11.5, 11, { f: this.bold, color: MUTED });
    this.y -= 26;
  }
  subTitle(s: string) {
    this.ensure(30);
    this.text(s, M, this.y - 8.5, 8.4, { f: this.bold, color: DARK });
    this.y -= 14;
  }
  /** riquadri di sintesi: valore grande e didascalia */
  kpis(items: { value: string; label: string; color?: RGB }[]) {
    const h = 46;
    this.ensure(h + 8);
    const cw = W / items.length;
    this.page.drawRectangle({ x: M, y: this.y - h, width: W, height: h, borderColor: LINE, borderWidth: 0.7 });
    items.forEach((k, i) => {
      const x = M + i * cw;
      if (i) this.page.drawLine({ start: { x, y: this.y - h + 6 }, end: { x, y: this.y - 6 }, thickness: 0.6, color: LINE });
      const v = this.wrap(k.value, 12, cw - 8, this.bold)[0] ?? '';
      this.text(v, x + (cw - this.bold.widthOfTextAtSize(v, 12)) / 2, this.y - 20, 12, { f: this.bold, color: k.color ?? INK });
      const l = this.wrap(k.label, 7.2, cw - 8)[0] ?? '';
      this.text(l, x + (cw - this.font.widthOfTextAtSize(l, 7.2)) / 2, this.y - 34, 7.2, { color: MUTED });
    });
    this.y -= h + 12;
  }
  /** tabella con intestazione blu; `labelCol`: la prima colonna in grigio (tabelle parametro / valore) */
  table(head: string[], rows: { cells: string[]; color?: RGB }[], widths: number[], opts: { labelCol?: boolean; size?: number } = {}) {
    const size = opts.size ?? 8.2;
    const pad = 4;
    const drawHead = () => {
      this.ensure(32);
      this.page.drawRectangle({ x: M, y: this.y - 13, width: W, height: 13, color: BLUE });
      let x = M;
      head.forEach((h, i) => {
        this.text(h.toUpperCase(), x + pad, this.y - 9.4, 7.2, { f: this.bold, color: WHITE });
        x += widths[i] * W;
      });
      this.y -= 13;
    };
    drawHead();
    rows.forEach((r, ri) => {
      const wrapped = r.cells.map((c, i) => this.wrap(c, size, widths[i] * W - 2 * pad, i === 0 && opts.labelCol ? this.font : this.font).slice(0, 6));
      const lines = Math.max(1, ...wrapped.map((w) => w.length));
      const h = lines * size * 1.32 + 5;
      if (this.y - h < 52) {
        this.newPage();
        drawHead();
      }
      if (ri % 2 === 1) this.page.drawRectangle({ x: M, y: this.y - h, width: W, height: h, color: ROW });
      let x = M;
      wrapped.forEach((cell, i) => {
        cell.forEach((l, li) =>
          this.text(l, x + pad, this.y - 3.5 - size - li * size * 1.32, size, {
            color: i === 0 && opts.labelCol ? LABEL : i === 0 && r.color ? r.color : DARK,
            f: i === 0 && r.color ? this.bold : this.font,
          })
        );
        x += widths[i] * W;
      });
      this.y -= h;
      this.page.drawLine({ start: { x: M, y: this.y }, end: { x: M + W, y: this.y }, thickness: 0.4, color: LINE });
    });
    this.y -= 10;
  }
  image(img: PDFImage, x: number, y: number, w: number, h: number) {
    this.page.drawRectangle({ x, y, width: w, height: h, borderColor: LINE, borderWidth: 0.6 });
    const c = Math.min(w / img.width, h / img.height);
    const cw = img.width * c;
    const ch = img.height * c;
    this.page.drawImage(img, { x: x + (w - cw) / 2, y: y + (h - ch) / 2, width: cw, height: ch });
  }
}

export async function buildPropertyPdf(
  p: PdfProperty,
  extra: { valuation: Valuation | null; str: StrPotential | null; client: boolean; generatedBy?: string; version?: string }
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(`Scheda immobile: ${plainTitle(p.title)}`);
  doc.setAuthor('vHouse');
  doc.setCreator('vHouse');
  // carattere PT Sans Narrow (ParaType, licenza SIL OFL), incorporato; se manca il file, Helvetica
  let font: PDFFont;
  let bold: PDFFont;
  try {
    doc.registerFontkit(fontkit);
    const dir = path.join(process.cwd(), 'src', 'data', 'fonts');
    font = await doc.embedFont(fs.readFileSync(path.join(dir, 'PTSansNarrow-Regular.ttf')), { subset: true });
    bold = await doc.embedFont(fs.readFileSync(path.join(dir, 'PTSansNarrow-Bold.ttf')), { subset: true });
  } catch {
    font = await doc.embedFont(StandardFonts.Helvetica);
    bold = await doc.embedFont(StandardFonts.HelveticaBold);
  }
  const now = new Date();
  const w = new Writer(doc, font, bold, `Scheda immobile: ${plainTitle(p.title)}`, dateTime(now));
  const client = extra.client;
  const v = extra.valuation;
  const s = extra.str;

  const urls = [...new Set(p.images.filter((u) => /^https?:\/\//.test(u)))].slice(0, 18);
  const seen = new Set<string>();
  const imgs = (await Promise.all(urls.map((u) => loadImage(doc, u, seen)))).filter((x): x is PDFImage => x !== null);

  const isAuction = /^\[ASTA\]/.test(p.title) || p.auctionBasePrice != null;
  const zone = p.omiZone ? getOmiZone(p.omiZone) : null;
  const zoneName = zone?.name ? titleCase(zone.name) : null;
  const place = [p.quartiere, p.comune].filter(Boolean).join(', ');
  const links = p.listings.filter((l) => l.originalUrl);
  const phones = [p.advertiserPhone, p.otherPhones].filter(Boolean).join(' · ');
  const desc = (p.description || '').replace(/\n{3,}/g, '\n\n').trim().slice(0, 9000);

  // capitoli presenti (per l'indice del frontespizio)
  const chapters: string[] = ['Sintesi', 'Prezzo e valutazione', 'Caratteristiche', 'Posizione e zona'];
  if (s) chapters.push('B&B e affitto breve');
  if (isAuction) chapters.push('Asta giudiziaria');
  if (desc) chapters.push('Descrizione');
  if (imgs.length > 1) chapters.push('Foto');
  if (p.priceHistory.length) chapters.push('Storia del prezzo');
  if (!client && (links.length || p.advertiserName || phones || p.ownerContact)) chapters.push('Annunci e contatti');
  if (!client && p.privateNotes?.trim()) chapters.push('Note private');
  chapters.push('Criteri e avvertenze');
  const num = (t: string) => chapters.indexOf(t) + 1;

  // ================= frontespizio =================
  w.page = doc.addPage(A4);
  w.pageNo = 1;
  const bandH = 212;
  const top = A4[1];
  w.page.drawRectangle({ x: 0, y: top - bandH, width: A4[0], height: bandH, color: BLUE_BAND });
  w.text('vHOUSE', M, top - 40, 14, { f: bold, color: WHITE });
  w.text('Real estate intelligence · Roma e provincia · mercato libero e aste', M, top - 52, 7.5, { color: LIGHT1 });
  const badge = client ? 'SCHEDA INFORMATIVA' : 'SCHEDA IMMOBILE';
  const bw = bold.widthOfTextAtSize(badge, 7) + 44;
  w.page.drawRectangle({ x: A4[0] - M - bw, y: top - 50, width: bw, height: 16, color: hex('#0b2d5e') });
  w.text(badge, A4[0] - M - bw + 22, top - 44.5, 7, { f: bold, color: WHITE });
  const tl = w.wrap(`Scheda immobile: ${plainTitle(p.title)}`, 18, W, bold).slice(0, 3);
  let ty = top - 108 + (tl.length - 1) * 11;
  for (const l of tl) {
    w.text(l, M, ty, 18, { f: bold, color: WHITE });
    ty -= 22;
  }
  w.text([TYPE[p.propertyType] || p.propertyType, place, eur(p.price), p.surfaceSqm ? `${p.surfaceSqm} m²` : null].filter(Boolean).join(' · '), M, ty - 2, 10.5, { color: LIGHT2 });
  w.text(`vHouse · ${dateTime(now)}`, M, top - bandH + 24, 8, { color: LIGHT1 });

  w.y = top - bandH - 22;
  w.para(
    `La scheda raccoglie tutto ciò che vHouse conosce di questo immobile: prezzo e confronto con il mercato della zona (quotazioni OMI, prezzi reali degli atti di vendita, annunci simili), caratteristiche, posizione e zona OMI${s ? ', convenienza come B&B o affitto breve' : ''}${isAuction ? ', dati dell’asta' : ''}, descrizione, foto e storia del prezzo.`,
    8,
    { color: INK }
  );
  w.para(
    client
      ? 'I valori sono stime indicative calcolate su dati pubblici e di mercato: non costituiscono perizia né offerta contrattuale.'
      : 'Documento interno: contiene contatti dell’inserzionista, score e note del team. Per il cliente usare la versione “scheda informativa”.',
    8,
    { color: INK, gap: 10 }
  );

  // riferimenti (sinistra) e indice (destra)
  const colW = (W - 14) / 2;
  const refs: [string, string][] = [
    ['Immobile', p.title],
    ['Tipologia', TYPE[p.propertyType] || p.propertyType],
    ['Contratto', p.contractType === 'AFFITTO' ? 'Locazione' : 'Vendita'],
    ['Stato', STATUS[p.status] || p.status],
    ['Zona', place || p.comune],
    ['Zona OMI', p.omiZone ? `${p.omiZone}${zoneName ? ` · ${zoneName}` : ''}` : '—'],
    ['Inserzionista', p.advertiserType === 'PRIVATO' ? 'Privato' : 'Agenzia'],
    ['Pubblicato il', date(p.publishedAt)],
    ['Generato il', dateTime(now)],
    ...(extra.generatedBy && !client ? ([['Richiesto da', extra.generatedBy]] as [string, string][]) : []),
    ['Codice scheda', p.id],
    ...(extra.version ? ([['Versione vHouse', extra.version]] as [string, string][]) : []),
  ];
  const boxTop = w.y;
  const rowH = 13;
  const drawBox = (x: number, title: string, rows: [string, string | null][]) => {
    let y = boxTop;
    w.page.drawRectangle({ x, y: y - 13, width: colW, height: 13, color: BLUE });
    w.text(title, x + 4, y - 9.2, 7.5, { f: bold, color: WHITE });
    y -= 13;
    for (const [a, b] of rows) {
      w.page.drawRectangle({ x, y: y - rowH, width: colW, height: rowH, borderColor: LINE, borderWidth: 0.5 });
      if (b === null) w.text(w.wrap(a, 7.6, colW - 8, bold)[0] ?? '', x + 4, y - 9.2, 7.6, { f: bold, color: DARK });
      else {
        w.page.drawLine({ start: { x: x + colW * 0.36, y }, end: { x: x + colW * 0.36, y: y - rowH }, thickness: 0.5, color: LINE });
        w.text(a, x + 4, y - 9.2, 7.6, { color: LABEL });
        w.text(w.wrap(b, 7.6, colW * 0.64 - 8)[0] ?? '', x + colW * 0.36 + 4, y - 9.2, 7.6, { color: DARK });
      }
      y -= rowH;
    }
    return y;
  };
  const yA = drawBox(M, 'Riferimenti', refs);
  const yB = drawBox(M + colW + 14, 'Contenuto del documento', chapters.map((c, i) => [`${i + 1}. ${c}`, null]));
  w.y = Math.min(yA, yB) - 14;

  // foto principale
  if (imgs[0]) {
    const h = Math.min(250, w.y - 150);
    if (h > 120) {
      w.image(imgs[0], M, w.y - h, W, h);
      w.y -= h + 14;
    }
  }
  // nota e riga di sintesi
  const note = 'Documento prodotto dai dati già raccolti da vHouse (annunci pubblici, quotazioni OMI, atti di vendita dell’Agenzia delle Entrate, dati aperti Inside Airbnb). Prezzi e valori aggiornati alla data indicata.';
  const nl = w.wrap(note, 7.2, W - 20);
  const nh = nl.length * 10 + 14;
  w.page.drawRectangle({ x: M, y: w.y - nh, width: W, height: nh, color: hex('#f8fafc'), borderColor: LINE, borderWidth: 0.7 });
  nl.forEach((l, i) => w.text(l, M + 10, w.y - 14 - i * 10, 7.2, { color: INK }));
  w.y -= nh + 18;
  const summary: string[] = [`${TYPE[p.propertyType] || ''} ${place ? `in ${place}` : ''}`.trim(), eur(p.price)];
  if (v?.omi) summary.push(v.omi.dealPct > 0 ? `${v.omi.dealPct}% sopra la stima OMI` : v.omi.dealPct < 0 ? `${-v.omi.dealPct}% sotto la stima OMI` : 'in linea con la stima OMI');
  if (s) summary.push(VERDICT[s.verdict].charAt(0).toLowerCase() + VERDICT[s.verdict].slice(1));
  if (!client && p.latestScore != null) summary.push(`score ${p.latestScore}/100`);
  w.para(summary.join(' · ') + '.', 8.5, { f: bold, color: DARK });

  // ================= capitoli =================
  w.newPage();

  // 1. Sintesi
  w.section(num('Sintesi'), 'Sintesi');
  const devColor = p.zoneDeviationPct == null ? INK : p.zoneDeviationPct <= -10 ? GREEN : p.zoneDeviationPct >= 10 ? RED : INK;
  w.kpis([
    { value: eur(p.price), label: p.contractType === 'AFFITTO' ? 'canone mensile' : isAuction ? 'prezzo base' : 'prezzo richiesto', color: BLUE },
    { value: p.surfaceSqm ? `${eur(p.pricePerSqm || Math.round(p.price / p.surfaceSqm))}` : '—', label: 'al m²' },
    { value: p.surfaceSqm ? `${p.surfaceSqm} m²` : '—', label: 'superficie' },
    { value: p.rooms != null ? String(p.rooms) : '—', label: 'locali' },
    { value: p.zoneDeviationPct != null ? pct(Math.round(p.zoneDeviationPct * 10) / 10) : '—', label: 'rispetto alla zona', color: devColor },
    client ? { value: String(p.daysOnMarket), label: 'giorni online' } : { value: p.latestScore != null ? `${p.latestScore}/100` : '—', label: 'opportunity score', color: BLUE },
  ]);
  const obs: string[] = [];
  obs.push(`${TYPE[p.propertyType] || p.propertyType} ${p.contractType === 'AFFITTO' ? 'in affitto' : 'in vendita'}${place ? ` in ${place}` : ''}${p.omiZone ? ` (zona OMI ${p.omiZone}${zoneName ? `, ${zoneName}` : ''})` : ''}.`);
  if (v?.omi) obs.push(`Valore OMI stimato ${eur(v.omi.estimate)} (forchetta ${eur(v.omi.min)} – ${eur(v.omi.max)}): il prezzo è ${v.omi.dealPct > 0 ? `${v.omi.dealPct}% sopra` : v.omi.dealPct < 0 ? `${-v.omi.dealPct}% sotto` : 'in linea con'} la stima.`);
  if (v?.sold) obs.push(`Prezzi reali pagati in zona: mediana ${eur(v.sold.medianSqm)}/m² su ${v.sold.count} atti negli ultimi ${v.sold.months} mesi (stima ${eur(v.sold.estimate)}).`);
  if (s) obs.push(`${VERDICT[s.verdict]}: circa ${eur(s.nightly)} a notte, netto ${eur(s.netTypical)} – ${eur(s.netYear)} l’anno${s.ltrYear ? ` contro ${eur(s.ltrYear)} di affitto lungo` : ''}.`);
  if (isAuction) obs.push(`Asta giudiziaria${p.auctionDate ? ` del ${date(p.auctionDate)}` : ''}${p.auctionMinOffer ? `, offerta minima ${eur(p.auctionMinOffer)}` : ''}.`);
  const drops = p.priceHistory.filter((h) => (h.changePct ?? 0) < 0);
  if (drops.length) obs.push(`${drops.length} ${drops.length === 1 ? 'ribasso' : 'ribassi'} di prezzo dalla prima pubblicazione.`);
  obs.push(`Online dal ${date(p.publishedAt)} (${p.daysOnMarket} ${p.daysOnMarket === 1 ? 'giorno' : 'giorni'}).`);
  w.subTitle('Le prime osservazioni:');
  w.bullets(obs);

  // 2. Prezzo e valutazione
  w.section(num('Prezzo e valutazione'), 'Prezzo e valutazione');
  const vrows: { cells: string[]; color?: RGB }[] = [];
  vrows.push({ cells: [p.contractType === 'AFFITTO' ? 'Canone richiesto' : 'Prezzo richiesto', eur(p.price), '', p.surfaceSqm ? `${eur(Math.round(p.price / p.surfaceSqm))}/m²` : '—', ''] });
  const dealCell = (d: number) => (d > 0 ? `${d}% sopra` : d < 0 ? `${-d}% sotto` : 'in linea');
  if (v?.omi) vrows.push({ cells: [v.omi.source === 'ANNUNCI' ? 'Forchetta da annunci' : `Valore OMI ${v.omi.semester ?? ''}`.trim(), eur(v.omi.estimate), `${eur(v.omi.min)} – ${eur(v.omi.max)}`, `${eur(v.omi.estimateSqm)}/m²`, dealCell(v.omi.dealPct)] });
  if (v?.sold) vrows.push({ cells: [`Prezzi reali di vendita (${v.sold.count} atti)`, eur(v.sold.estimate), v.sold.scope || `ultimi ${v.sold.months} mesi`, `${eur(v.sold.medianSqm)}/m²`, dealCell(v.sold.dealPct)] });
  if (v?.asking) vrows.push({ cells: [`Quotazione da annunci (${v.asking.count})`, eur(v.asking.estimate), v.asking.scope, `${eur(v.asking.realSqm)}/m²`, dealCell(v.asking.dealPct)] });
  w.table(['Metodo', 'Stima', 'Forchetta / ambito', '€/m²', 'Prezzo rispetto alla stima'], vrows, [0.3, 0.14, 0.26, 0.12, 0.18]);
  if (v?.omi?.factors?.length) {
    w.subTitle('Posizione nella forchetta OMI (scaletta delle caratteristiche):');
    w.table(['Caratteristica', 'Punti'], [...v.omi.factors.map((f) => ({ cells: [f.label, f.delta > 0 ? `+${f.delta}` : String(f.delta)] })), { cells: ['Totale (0 = minimo OMI, 100 = massimo)', `${v.omi.position}/100`], color: BLUE }], [0.8, 0.2], { labelCol: true });
  }
  if (v?.notes?.length) w.para(v.notes.join(' '), 7.2, { color: MUTED });

  // 3. Caratteristiche
  w.section(num('Caratteristiche'), 'Caratteristiche');
  const f = p.features;
  const yes = (b: boolean | undefined) => (b ? 'Sì' : 'No');
  const feat: [string, string][] = [
    ['Tipologia', TYPE[p.propertyType] || p.propertyType],
    ['Superficie', p.surfaceSqm ? `${p.surfaceSqm} m²` : '—'],
    ['Locali', p.rooms != null ? String(p.rooms) : '—'],
    ['Camere da letto', p.bedrooms != null ? String(p.bedrooms) : '—'],
    ['Bagni', p.bathrooms != null ? String(p.bathrooms) : '—'],
    ['Piano', p.floor || '—'],
    ['Stato', CONDITION[p.condition] || p.condition],
    ['Classe energetica', p.energyClass || '—'],
    ['Riscaldamento', f?.heatingType || '—'],
    ['Esposizione', f?.exposure || '—'],
    ['Ascensore', yes(f?.hasElevator)],
    ['Balcone', yes(f?.hasBalcony)],
    ['Terrazzo', yes(f?.hasTerrace)],
    ['Giardino', yes(f?.hasGarden)],
    ['Box', yes(f?.hasGarage)],
    ['Posto auto', yes(f?.hasParking)],
    ['Cantina', yes(f?.hasCellar)],
  ];
  w.table(['Parametro', 'Valore rilevato'], feat.map(([a, b]) => ({ cells: [a, b] })), [0.4, 0.6], { labelCol: true });

  // 4. Posizione e zona
  w.section(num('Posizione e zona'), 'Posizione e zona');
  const pos: [string, string][] = [
    ['Indirizzo', p.address || '—'],
    ['Quartiere', p.quartiere || '—'],
    ...(p.municipio ? ([['Municipio', p.municipio]] as [string, string][]) : []),
    ['Comune', p.comune],
    ['Provincia', p.provincia || '—'],
    ['Zona OMI', p.omiZone ? `${p.omiZone}${zoneName ? ` · ${zoneName}` : ''}` : '—'],
    ...(v?.omi ? ([['Quotazione OMI zona', `${eur(v.omi.minSqm)} – ${eur(v.omi.maxSqm)} al m²`]] as [string, string][]) : []),
  ];
  w.table(['Parametro', 'Valore'], pos.map(([a, b]) => ({ cells: [a, b] })), [0.4, 0.6], { labelCol: true });

  // 5. B&B
  if (s) {
    w.section(num('B&B e affitto breve'), 'B&B e affitto breve', VERDICT[s.verdict]);
    w.kpis([
      { value: eur(s.nightly), label: 'a notte' },
      { value: `${Math.round((s.occupancyTypicalPct / 100) * 365)} – ${Math.round((s.occupancyPct / 100) * 365)}`, label: 'notti l’anno (normale – ben gestita)' },
      { value: `${eur(s.netTypical)} – ${eur(s.netYear)}`, label: 'netto l’anno' },
      { value: s.ltrYear ? eur(s.ltrYear) : 'n.d.', label: 'affitto lungo l’anno' },
      { value: s.premiumPct != null ? pct(s.premiumPct) : '—', label: 'ben gestita vs affitto lungo', color: s.verdict === 'ADATTO' ? GREEN : s.verdict === 'DA_VALUTARE' ? AMBER : MUTED },
    ]);
    w.subTitle('Perché questo giudizio:');
    s.why.forEach((t, i) => w.para(`${i + 1}. ${t}`, 8.6, { gap: 1.5, f: t.startsWith('Conclusione') ? bold : font }));
    const n = s.nearby;
    if (n && n.groups.length) {
      w.y -= 6;
      w.subTitle(`Tariffe attuali nei dintorni (${n.total} case intere su Airbnb entro ${n.radiusM >= 1000 ? `${(n.radiusM / 1000).toLocaleString('it-IT')} km` : `${n.radiusM} m`}${n.snapshot ? `, rilevate il ${date(n.snapshot)}` : ''}):`);
      w.table(
        ['Camere', 'Case', 'A notte (media)', 'Metà degli annunci tra', 'Notti l’anno'],
        n.groups.map((g) => ({ cells: [`${g.bedrooms >= 3 ? '3 o più' : g.bedrooms}`, String(g.n), eur(g.price), `${eur(g.priceP25)} – ${eur(g.priceP75)}`, String(g.nights)] })),
        [0.16, 0.12, 0.22, 0.3, 0.2]
      );
      if (n.closest.length)
        w.para(`Le più vicine con lo stesso numero di camere: ${n.closest.map((c) => `${eur(c.price)}/notte (${c.nights} notti, ${c.distM} m)`).join('; ')}.`, 7.2, { color: MUTED });
    }
    if (s.pois && s.pois.items.length) {
      w.y -= 6;
      w.subTitle(`Luoghi interessanti vicini (distanze ${s.pois.center === 'INDIRIZZO' ? 'dall’indirizzo' : 'dal centro della zona'}):`);
      w.table(
        ['Luogo', 'Tipo', 'Distanza', 'A piedi'],
        s.pois.items.map((x) => ({ cells: [x.name, POI_KIND[x.kind], `${x.km.toLocaleString('it-IT')} km`, x.walkMin != null ? `${x.walkMin} min` : '—'] })),
        [0.5, 0.18, 0.16, 0.16]
      );
    }
    w.para('Fonte: Inside Airbnb, dati aperti CC BY 4.0. Netto = lordo meno commissioni (~15%), pulizie e biancheria (~18%) e utenze (~€1.800 l’anno).', 7, { color: MUTED });
  }

  // 6. Asta
  if (isAuction) {
    w.section(num('Asta giudiziaria'), 'Asta giudiziaria');
    w.table(
      ['Parametro', 'Valore'],
      [
        ['Data asta', date(p.auctionDate)],
        ['Prezzo base', eur(p.auctionBasePrice ?? p.price)],
        ['Offerta minima', eur(p.auctionMinOffer)],
        ['Occupazione', p.occupancy || '—'],
      ].map(([a, b]) => ({ cells: [a, b] })),
      [0.4, 0.6],
      { labelCol: true }
    );
  }

  // 7. Descrizione
  if (desc) {
    w.section(num('Descrizione'), 'Descrizione', 'testo dell’annuncio');
    w.para(desc, 9);
  }

  // 8. Foto
  const gallery = imgs.slice(1, 13);
  if (gallery.length) {
    const cols = 3;
    const gap = 8;
    const cw = (W - gap * (cols - 1)) / cols;
    const ch = cw * 0.72;
    w.section(num('Foto'), 'Foto', `${imgs.length} immagini`, ch + 12);
    for (let i = 0; i < gallery.length; i += cols) {
      w.ensure(ch + gap);
      gallery.slice(i, i + cols).forEach((img, j) => w.image(img, M + j * (cw + gap), w.y - ch, cw, ch));
      w.y -= ch + gap;
    }
    w.y -= 4;
  }

  // 9. Storia del prezzo
  if (p.priceHistory.length) {
    w.section(num('Storia del prezzo'), 'Storia del prezzo', `${p.priceHistory.length} ${p.priceHistory.length === 1 ? 'rilevazione' : 'rilevazioni'}`);
    w.table(
      ['Data', 'Prezzo', 'Variazione', 'Nota'],
      p.priceHistory.slice(0, 20).map((h) => ({ cells: [date(h.recordedAt), eur(h.price), h.changePct != null ? pct(h.changePct) : '—', h.note || ''] })),
      [0.16, 0.18, 0.14, 0.52]
    );
  }

  // 10. Annunci e contatti (solo interno)
  if (chapters.includes('Annunci e contatti')) {
    w.section(num('Annunci e contatti'), 'Annunci e contatti');
    const crow: { cells: string[] }[] = [];
    if (p.advertiserName || phones) crow.push({ cells: [p.advertiserType === 'PRIVATO' ? 'Proprietario' : 'Inserzionista', [p.advertiserName, phones].filter(Boolean).join(' · ')] });
    if (p.ownerContact) crow.push({ cells: ['Contatto in rubrica', [`${p.ownerContact.firstName} ${p.ownerContact.lastName}`.trim(), p.ownerContact.phone, p.ownerContact.email].filter(Boolean).join(' · ')] });
    for (const l of links.slice(0, 10)) crow.push({ cells: [l.source.name, l.originalUrl!] });
    w.table(['Fonte', 'Dettaglio'], crow, [0.28, 0.72], { labelCol: true });
  }

  // 11. Note private (solo interno)
  if (chapters.includes('Note private')) {
    w.section(num('Note private'), 'Note private');
    w.para(p.privateNotes!.trim(), 9);
  }

  // ultimo: criteri
  w.section(num('Criteri e avvertenze'), 'Criteri e avvertenze', undefined, 120);
  w.bullets([
    'Valore OMI: forchetta ufficiale dell’Agenzia delle Entrate per zona e tipologia; la posizione nella forchetta dipende dalle caratteristiche (stato, box, spazi esterni, piano, esposizione, classe energetica).',
    'Prezzi reali di vendita: mediana dei prezzi dichiarati negli atti di compravendita della stessa zona OMI.',
    'Quotazione da annunci: mediana dei prezzi richiesti degli annunci simili, corretta per lo sconto medio tra prezzo richiesto e prezzo di vendita.',
    ...(s ? ['B&B: confronto tra affitto breve (dati reali Airbnb della zona) e affitto lungo (annunci in affitto o quotazione OMI di locazione); servono CIN, comunicazione al Comune e verifica del regolamento di condominio.'] : []),
    'Tutti i valori sono indicativi e riferiti alla data del documento: non costituiscono perizia di stima né offerta contrattuale.',
  ]);

  // ---- piè di pagina
  const pages = doc.getPages();
  const left = client
    ? '© 2026 vHouse · DS Consulting · Scheda informativa: dati indicativi, non costituisce perizia né offerta.'
    : '© 2026 vHouse · DS Consulting · Documento riservato: contiene contatti e valutazioni interne.';
  pages.forEach((pg, i) => {
    const right = `vHouse · scheda immobile · ${i === 0 ? 'frontespizio' : `pagina ${i + 1}`}`;
    pg.drawLine({ start: { x: M, y: 36 }, end: { x: A4[0] - M, y: 36 }, thickness: 0.5, color: LINE });
    pg.drawText(w.safe(left), { x: M, y: 24, size: 7, font, color: MUTED });
    pg.drawText(w.safe(right), { x: A4[0] - M - font.widthOfTextAtSize(w.safe(right), 7), y: 24, size: 7, font, color: MUTED });
  });
  return doc.save();
}
