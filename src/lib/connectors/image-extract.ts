/**
 * Foto di una scheda annuncio. Si salvano i link alle immagini originali (non copie) e si mostrano
 * con un rimando alla fonte. Ordine di affidabilità:
 *  1. dati strutturati (JSON-LD "image", gallerie JSON incorporate come RE/MAX)
 *  2. immagine di anteprima (og:image / twitter:image)
 *  3. immagini della galleria nella pagina con lo stesso percorso dell'anteprima
 *  4. aste: allegati "Foto-…" pubblicati dal portale
 */
const IMG_EXT_RE = /\.(?:jpe?g|png|webp|avif)(?:$|[?#])/i;
// loghi, icone e immagini di servizio
const NOT_PHOTO_RE =
  /(logo|icon|sprite|favicon|avatar|placeholder|banner|badge|flag|social|share|watermark|marker|pin\.|loading|spinner|blank|pixel|tracking|\/agents?\/|\/agenti\/|\/team\/|\/staff\/|profile|planimetri|floorplan|floor-plan|blueprint|pianta|qr|cookie|app-store|google-play|favimage|team_member|\.svg|[-_/]w_(?:[1-9]\d?|1\d\d)[,%]|-\d{2,3}x\d{2,3}\.)/i;

function abs(u: string, base: URL): string | null {
  try {
    const url = new URL(u.replace(/\\\//g, '/').replace(/&amp;/g, '&').trim(), base);
    if (!/^https?:$/.test(url.protocol)) return null;
    return url.toString();
  } catch {
    return null;
  }
}

function dirOf(u: string): string {
  try {
    const url = new URL(u);
    return url.host + url.pathname.replace(/\/[^/]*$/, '/');
  } catch {
    return '';
  }
}

export function extractListingImages(html: string, pageUrl: URL, max = 15): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const add = (raw: string | undefined | null) => {
    if (!raw || out.length >= max) return;
    const u = abs(raw, pageUrl);
    if (!u || NOT_PHOTO_RE.test(u)) return;
    // le immagini senza estensione sono ammesse solo dai dati strutturati (CDN con parametri)
    const key = u.replace(/[?#].*$/, '').toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push(u);
  };

  // 1. JSON-LD
  for (const m of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    let data: unknown;
    try {
      data = JSON.parse(m[1].trim());
    } catch {
      continue;
    }
    const visit = (node: unknown, depth: number) => {
      if (!node || typeof node !== 'object' || depth > 6) return;
      if (Array.isArray(node)) return node.forEach((n) => visit(n, depth + 1));
      const o = node as Record<string, unknown>;
      const type = String(o['@type'] || '');
      // le immagini di agenzie/organizzazioni sono loghi
      if (/Organization|RealEstateAgent|LocalBusiness|Person|WebSite|BreadcrumbList/.test(type)) return;
      const img = o.image ?? o.photo;
      const list = Array.isArray(img) ? img : img ? [img] : [];
      for (const it of list) {
        if (typeof it === 'string') add(it);
        else if (it && typeof it === 'object') add(String((it as Record<string, unknown>).contentUrl || (it as Record<string, unknown>).url || ''));
      }
      for (const v of Object.values(o)) if (v && typeof v === 'object') visit(v, depth + 1);
    };
    visit(data, 0);
  }

  // gallerie JSON incorporate: "images"/"photos"/"gallery": [ { "url": "…jpg" } ] (es. RE/MAX, Tecnocasa)
  const decoded = html.replace(/&quot;/g, '"').replace(/\\"/g, '"').replace(/\\\//g, '/');
  for (const g of decoded.matchAll(/"(?:images|photos|gallery|foto|pictures|media)"\s*:\s*\[([\s\S]{0,20000}?)\]/gi)) {
    for (const u of g[1].matchAll(/"(?:url|src|large|big|original|full|image|path)"\s*:\s*"([^"]+)"/gi)) {
      if (IMG_EXT_RE.test(u[1]) || /\/(images?|photos?|foto|media)\//i.test(u[1])) add(u[1]);
    }
    for (const u of g[1].matchAll(/"(https?:\/\/[^"]+\.(?:jpe?g|png|webp)(?:\?[^"]*)?)"/gi)) add(u[1]);
  }

  // 2. anteprima
  const og =
    html.match(/<meta[^>]+property=["']og:image(?::secure_url)?["'][^>]+content=["']([^"']+)["']/i)?.[1] ||
    html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i)?.[1] ||
    html.match(/<meta[^>]+name=["']twitter:image["'][^>]+content=["']([^"']+)["']/i)?.[1];
  add(og);

  // 3. galleria nella pagina: immagini nella stessa cartella dell'anteprima o della prima foto trovata
  const ref = out[0] ? dirOf(out[0]) : '';
  if (ref && out.length < max) {
    for (const m of html.matchAll(/(?:src|data-src|data-lazy|data-original|href|data-full|data-zoom-image)=["']([^"']+)["']/gi)) {
      const u = abs(m[1], pageUrl);
      if (u && IMG_EXT_RE.test(u) && dirOf(u) === ref) add(u);
    }
  }

  // 4. aste: allegati fotografici (es. astegiudiziarie /Allegato/Foto-RM-EI-…jpg/<lotto>)
  for (const m of html.matchAll(/href=["']([^"']*\/allegat[oi]\/foto[^"']*\.(?:jpe?g|png)[^"']*)["']/gi)) add(m[1]);

  // 5. galleria generica: il gruppo più numeroso di immagini con lo stesso percorso
  if (out.length < 3) {
    const SIZE_NAME = /^(detail|card|thumb|thumbnail|small|medium|large|big|original|full|main)\.(?:jpe?g|png|webp)$/i;
    const groups = new Map<string, string[]>();
    const decodedAll = html.replace(/&quot;/g, '"').split('\/').join('/');
    for (const m of decodedAll.matchAll(/(?:https?:)?\/\/[^"'\s()<>]+\.(?:jpe?g|png|webp)(?:\?[^"'\s()<>]*)?/gi)) {
      const u = abs(m[0].startsWith('//') ? `https:${m[0]}` : m[0], pageUrl);
      if (!u || NOT_PHOTO_RE.test(u)) continue;
      const url = new URL(u);
      const segs = url.pathname.split('/').filter(Boolean);
      if (segs.length < 2) continue;
      // varianti della stessa foto (detail/card…): una sola per cartella
      const photoKey = SIZE_NAME.test(segs[segs.length - 1]) ? segs.slice(0, -1).join('/') : segs.join('/');
      const groupKey = url.host + '/' + segs.slice(0, SIZE_NAME.test(segs[segs.length - 1]) ? -2 : -1).join('/');
      const list = groups.get(groupKey) || [];
      if (!list.some((x) => x.startsWith(photoKey + '|'))) list.push(`${photoKey}|${u}`);
      groups.set(groupKey, list);
    }
    const best = [...groups.values()].sort((a, b) => b.length - a.length)[0];
    if (best && best.length >= 3) for (const entry of best) add(entry.slice(entry.indexOf('|') + 1));
  }

  return out.slice(0, max);
}
