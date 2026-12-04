import { decodeEntities, extractContactsStructured } from './listing-extract';

/**
 * Contatti reali di un annuncio: l'agente/agenzia che lo pubblica, o per le aste
 * delegato, custode, curatore e gestore della vendita.
 *
 * Fonti, in ordine di affidabilità:
 *  1. dati JSON incorporati nella scheda (es. RE/MAX "agent"/"agency", Tecnocasa "agency")
 *  2. JSON-LD Schema.org (RealEstateAgent, provider, seller, Organization)
 *  3. referenti citati nel testo (aste: delegato, custode...)
 *  4. contatti del sito: link tel:/mailto:/WhatsApp, email protette da Cloudflare, telefoni etichettati
 */
export interface ListingContact {
  role: string; // Agente, Agenzia, Delegato alla vendita, Custode, Gestore vendita...
  name?: string;
  phone?: string;
  mobile?: string;
  email?: string;
  whatsapp?: string;
  address?: string;
  url?: string;
}

const AUCTION_HOST_RE = /(^|\.)(astegiudiziarie|fallcoaste|asteannunci|astalegale|pvp\.giustizia|reteaste|asteinvista|astebook)/i;

// email/telefoni di servizio da non proporre come contatto dell'annuncio
const EMAIL_BLACKLIST_RE =
  /(privacy|dpo@|gdpr|noreply|no-reply|webmaster|example\.|dominio\.com|email_del|destinatario|sentry|wixpress|@2x|\.png|\.jpg|\.webp|\.svg|pec\.|@pec|legalmail)/i;

export function normalizePhone(raw: string | undefined | null): string | undefined {
  if (!raw) return undefined;
  let s = decodeURIComponent(String(raw)).replace(/[^\d+]/g, '');
  if (s.startsWith('0039')) s = '+39' + s.slice(4);
  if (s.startsWith('39') && s.length >= 11 && /^39(0|3)/.test(s)) s = '+' + s;
  const digits = s.replace(/^\+39/, '');
  if (!/^(0\d{7,10}|3\d{8,9}|80[03]\d{3,7})$/.test(digits)) return undefined;
  return s.startsWith('+') ? s : `+39${digits}`;
}

function cleanEmail(raw: string | undefined | null): string | undefined {
  if (!raw) return undefined;
  const e = String(raw).trim().toLowerCase().replace(/^mailto:/, '').split('?')[0];
  if (!/^[\w.+-]+@[\w-]+(\.[\w-]+)+$/.test(e) || EMAIL_BLACKLIST_RE.test(e)) return undefined;
  return e;
}

function cleanName(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const s = decodeEntities(raw).replace(/\s+/g, ' ').trim();
  if (!s || s.length < 2 || s.length > 90 || /[{}]|^(email|nome|name|agente|agent)\b/i.test(s)) return undefined;
  return s;
}

/** Oggetto JSON bilanciato che inizia in `start` (posizione di '{'). */
function sliceObject(text: string, start: number, maxLen = 6000): string | null {
  let depth = 0;
  let inStr = false;
  for (let i = start; i < Math.min(text.length, start + maxLen); i++) {
    const c = text[i];
    if (inStr) {
      if (c === '\\') i++;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') inStr = true;
    else if (c === '{') depth++;
    else if (c === '}') {
      depth--;
      if (depth === 0) return text.slice(start, i + 1);
    }
  }
  return null;
}

type Obj = Record<string, unknown>;
const str = (o: Obj, ...keys: string[]) => {
  for (const k of keys) {
    const v = o[k];
    if (typeof v === 'string' && v.trim()) return v.trim();
    if (typeof v === 'number') return String(v);
  }
  return undefined;
};

function contactFromObject(o: Obj, role: string): ListingContact | null {
  const first = str(o, 'firstName', 'first_name', 'nome');
  const last = str(o, 'lastName', 'last_name', 'cognome');
  const name = cleanName(first || last ? `${first || ''} ${last || ''}` : str(o, 'name', 'nominative', 'fullName', 'displayName', 'title', 'legalName'));
  const address = (() => {
    const a = o.address;
    if (typeof a === 'string') return cleanName(a);
    if (a && typeof a === 'object') {
      const ao = a as Obj;
      return cleanName([str(ao, 'streetAddress'), str(ao, 'postalCode'), str(ao, 'addressLocality')].filter(Boolean).join(', '));
    }
    return undefined;
  })();
  const c: ListingContact = {
    role,
    name,
    phone: normalizePhone(str(o, 'phone_real', 'phone', 'telephone', 'telefono', 'phoneNumber', 'tel')),
    mobile: normalizePhone(str(o, 'mobile', 'mobilePhone', 'cellulare', 'cell', 'cellPhone')),
    email: cleanEmail(str(o, 'email', 'mail')),
    address,
    url: typeof o.url === 'string' && /^https?:\/\//.test(o.url) ? o.url : undefined,
  };
  if (c.mobile && c.mobile === c.phone) delete c.mobile;
  if (!c.phone && !c.mobile && !c.email && !c.name) return null;
  return c;
}

const EMBEDDED_KEYS: [RegExp, string][] = [
  [/"(agent|realEstateAgent|consultant|consulente|referente|broker|realtor)"\s*:\s*\{/g, 'Agente'],
  [/"(agency|agenzia|office|provider|seller|advertiser|inserzionista)"\s*:\s*\{/g, 'Agenzia'],
];

function fromEmbeddedJson(decoded: string): ListingContact[] {
  const out: ListingContact[] = [];
  for (const [re, role] of EMBEDDED_KEYS) {
    re.lastIndex = 0;
    let count = 0;
    let scanned = 0;
    for (const m of decoded.matchAll(re)) {
      if (count >= 3 || ++scanned > 80) break;
      const objText = sliceObject(decoded, (m.index ?? 0) + m[0].length - 1);
      if (!objText) continue;
      let obj: Obj | null = null;
      try {
        obj = JSON.parse(objText);
      } catch {
        continue;
      }
      if (!obj || typeof obj !== 'object') continue;
      const c = contactFromObject(obj, role);
      if (!c) continue;
      // senza recapiti né pagina profilo: testi dell'interfaccia o nomi generici, non contatti
      if (!c.phone && !c.mobile && !c.email && !c.url) continue;
      out.push(c);
      count++;
      // Tecnocasa: referenti dell'agenzia
      if (role === 'Agenzia' && Array.isArray(obj.team)) {
        for (const t of (obj.team as Obj[]).slice(0, 2)) {
          const n = cleanName(str(t, 'nominative', 'name'));
          if (n) out.push({ role: str(t, 'role') ? `Agente (${str(t, 'role')})` : 'Agente', name: n, phone: c.phone, email: c.email });
        }
      }
    }
  }
  return out;
}

function fromJsonLd(html: string): ListingContact[] {
  const out: ListingContact[] = [];
  for (const m of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    let data: unknown;
    try {
      data = JSON.parse(m[1].trim());
    } catch {
      continue;
    }
    const visit = (node: unknown, depth: number) => {
      if (!node || typeof node !== 'object' || depth > 5) return;
      if (Array.isArray(node)) return node.forEach((n) => visit(n, depth + 1));
      const o = node as Obj;
      const type = String(o['@type'] || '');
      if (/RealEstateAgent|LocalBusiness|Organization|Person|Corporation/.test(type) && (o.telephone || o.email)) {
        const c = contactFromObject(o, /Person/.test(type) ? 'Agente' : 'Agenzia');
        if (c) out.push(c);
      }
      for (const v of Object.values(o)) if (v && typeof v === 'object') visit(v, depth + 1);
    };
    visit(data, 0);
  }
  return out;
}

/** Email offuscate da Cloudflare ("[email protected]" + data-cfemail). */
function decodeCfEmail(hex: string): string {
  const key = parseInt(hex.slice(0, 2), 16);
  let s = '';
  for (let i = 2; i < hex.length; i += 2) s += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16) ^ key);
  return s;
}

function fromPageLinks(html: string): { phones: string[]; emails: string[]; whatsapp?: string } {
  const phones = new Set<string>();
  const emails = new Set<string>();
  for (const m of html.matchAll(/href=["']tel:([^"']+)["']/gi)) {
    const p = normalizePhone(m[1]);
    if (p) phones.add(p);
  }
  for (const m of html.matchAll(/href=["']mailto:([^"']+)["']/gi)) {
    const e = cleanEmail(m[1]);
    if (e) emails.add(e);
  }
  for (const m of html.matchAll(/data-cfemail=["']([0-9a-f]+)["']/gi)) {
    const e = cleanEmail(decodeCfEmail(m[1]));
    if (e) emails.add(e);
  }
  const wa = html.match(/(?:wa\.me\/|api\.whatsapp\.com\/send\/?\?phone=)(\+?\d{9,14})/i)?.[1];
  // telefoni nel testo solo se etichettati (evita partite IVA e codici)
  const text = decodeEntities(html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' '));
  for (const m of text.matchAll(
    /(?:tel(?:efono)?|cell(?:ulare)?|chiama(?:ci)?|phone|mobile|whatsapp|numero)\.?\s*:?\s*((?:\+39[\s.]?)?(?:0\d{1,3}|3\d{2})[\s./-]?\d{2,4}[\s./-]?\d{2,4}(?:[\s./-]?\d{2,4})?)/gi
  )) {
    const p = normalizePhone(m[1]);
    if (p) phones.add(p);
  }
  if (!phones.size) {
    // ultima risorsa: numeri scritti con separatori (le partite IVA non li hanno)
    for (const m of text.matchAll(/(?:\+39\s)?(?:0\d{1,3}|3\d{2})[ .]\d{2,4}[ .]?\d{2,4}(?:[ .]\d{2,4})?/g)) {
      const p = normalizePhone(m[0]);
      if (p) phones.add(p);
      if (phones.size >= 2) break;
    }
  }
  if (!emails.size) {
    for (const m of text.matchAll(/\b[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.(?:it|com|net|eu|org)\b/gi)) {
      const e = cleanEmail(m[0]);
      if (e) emails.add(e);
      if (emails.size >= 2) break;
    }
  }
  return { phones: [...phones].slice(0, 3), emails: [...emails].slice(0, 2), whatsapp: normalizePhone(wa) };
}

function siteName(html: string, url: URL): string {
  const og = html.match(/<meta[^>]+property=["']og:site_name["'][^>]+content=["']([^"']+)["']/i)?.[1];
  return cleanName(og) || url.hostname.replace(/^www\./, '');
}

/** Pulisce i nomi presi dal testo: frammenti di codice fiscale, ripetizioni, parole finali spurie. */
function cleanTextName(name: string): string | undefined {
  let tokens = name.split(/\s+/).filter((t) => !(t.length >= 4 && /^[A-Z0-9]+$/.test(t) && /\d|[A-Z]{5,}/.test(t)));
  const half = tokens.length / 2;
  if (tokens.length % 2 === 0 && tokens.slice(0, half).join(' ') === tokens.slice(half).join(' ')) tokens = tokens.slice(0, half);
  const out = tokens.join(' ').trim();
  return out.length >= 3 ? out : undefined;
}

const nameTokens = (n?: string) => new Set((n || '').toLowerCase().split(/\s+/).filter(Boolean));

function dedupe(list: ListingContact[]): ListingContact[] {
  const out: ListingContact[] = [];
  for (const c of list) {
    // stesso ruolo e nome contenuto nell'altro (es. "Giorgio" e "Calissoni Giorgio"): si uniscono
    const sub = out.find((o) => {
      if (o.role !== c.role || !o.name || !c.name) return false;
      const a = nameTokens(o.name);
      const b = nameTokens(c.name);
      return [...a].every((t) => b.has(t)) || [...b].every((t) => a.has(t));
    });
    if (sub) {
      if ((c.name?.length || 0) > (sub.name?.length || 0)) sub.name = c.name;
      sub.phone ||= c.phone;
      sub.mobile ||= c.mobile;
      sub.email ||= c.email;
      continue;
    }
    const key = (c.name || '').toLowerCase() + '|' + (c.email || c.mobile || c.phone || '');
    const dup = out.find(
      (o) =>
        (o.name || '').toLowerCase() + '|' + (o.email || o.mobile || o.phone || '') === key ||
        (c.name && o.name && o.name.toLowerCase() === c.name.toLowerCase() && o.role === c.role)
    );
    if (dup) {
      dup.phone ||= c.phone;
      dup.mobile ||= c.mobile;
      dup.email ||= c.email;
      dup.address ||= c.address;
      dup.url ||= c.url;
      continue;
    }
    out.push({ ...c });
  }
  return out;
}

export function extractListingContacts(html: string, pageUrl: URL, plainText?: string): ListingContact[] {
  const decoded = html
    .replace(/&quot;/g, '"')
    .replace(/&#0?34;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/\\"/g, '"');
  const isAuction = AUCTION_HOST_RE.test(pageUrl.hostname);

  const contacts: ListingContact[] = [];
  // 3. referenti nel testo (aste): sono i più specifici, vanno per primi
  // (solo aste: sulle pagine agenzia "agente"/"consulente" nel testo sono quasi sempre menu e slogan)
  if (plainText && isAuction) {
    for (const c of extractContactsStructured(plainText)) {
      const name = cleanTextName(c.name);
      if (!name) continue;
      contacts.push({ role: c.role, name, phone: normalizePhone(c.phone), email: cleanEmail(c.email) });
    }
  }
  if (!isAuction) {
    contacts.push(...fromEmbeddedJson(decoded));
    contacts.push(...fromJsonLd(html));
  }

  // 4. contatti generali del sito (agenzia o, per le aste, gestore del portale)
  const hasDirectChannel = contacts.some((c) => c.phone || c.mobile || c.email);
  if (!hasDirectChannel || isAuction) {
    const links = fromPageLinks(html);
    const ld = isAuction ? fromJsonLd(html)[0] : undefined;
    const general: ListingContact = {
      role: isAuction ? 'Gestore vendita / portale' : 'Agenzia',
      name: ld?.name || siteName(html, pageUrl),
      phone: ld?.phone || links.phones[0],
      mobile: links.phones.find((p) => p.startsWith('+393') && p !== links.phones[0]),
      email: ld?.email || links.emails[0],
      whatsapp: links.whatsapp,
      url: pageUrl.origin,
    };
    // recapiti già attribuiti a un referente specifico non si ripetono nel contatto generale
    const known = new Set(contacts.flatMap((c) => [c.phone, c.mobile, c.email].filter(Boolean)));
    for (const k of ['phone', 'mobile', 'email'] as const) if (general[k] && known.has(general[k]!)) delete general[k];
    if (general.phone || general.mobile || general.email || general.whatsapp) contacts.push(general);
  }

  return dedupe(contacts.filter((c) => c.phone || c.mobile || c.email || c.whatsapp || c.name)).slice(0, 6);
}
