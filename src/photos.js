// Photos of the places on the route and of the destination, from Wikipedia. Only images Wikipedia marks as
// freely licensed (pilicense=free) are used, and only with their photographer and licence, which the app shows
// under every photo. A place is found by its coordinates: first a Hebrew article near it that shares a word with
// its name, then the nearest English article with a photo. Answers are kept at the edge for a month.

const UA = { 'user-agent': 'HaniaGo/1.0 (https://go.hania360.com; trip photos shown with credit)' };
const MAX_POINTS = 12;

const api = (host, params) => 'https://' + host + '/w/api.php?' + new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', ...params });
async function getJson(url) {
  try { const r = await fetch(url, { headers: UA, cf: { cacheTtl: 86400, cacheEverything: true } }); return r.ok ? await r.json() : null; } catch { return null; }
}

// metres between two points
export function meters(la1, lo1, la2, lo2) {
  const R = 6371000, p = Math.PI / 180, a = Math.sin((la2 - la1) * p / 2) ** 2 + Math.cos(la1 * p) * Math.cos(la2 * p) * Math.sin((lo2 - lo1) * p / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

// HTML from the image page (the photographer is often a link) as short plain text
export function plain(html, max = 80) {
  const t = String(html || '').replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&[a-z#0-9]+;/gi, ' ').replace(/\s+/g, ' ').replace(/ ,/g, ',').trim();
  if (t.length <= max) return t;
  // several photographers (a montage): the first ones in full, then "and others"
  const cut = t.slice(0, max), at = Math.max(cut.lastIndexOf(','), cut.lastIndexOf(';'));
  return (at > 10 ? cut.slice(0, at) : cut.replace(/\s+\S*$/, '')) + ' ועוד';
}

// the licence and photographer of one image; null when the licence is not a free one we can credit
export function creditOf(ii) {
  const m = (ii && ii.extmetadata) || {}, lic = plain(m.LicenseShortName && m.LicenseShortName.value, 40);
  if (!lic || !/\b(CC|Creative Commons|Public domain|PD|CC0|GFDL|FAL|Attribution)\b/i.test(lic)) return null;
  return { license: lic, by: plain(m.Artist && m.Artist.value) || '', file: (ii && ii.descriptionurl) || '' };
}

const words = (s) => String(s || '').replace(/[״"׳'()\-,.:]/g, ' ').split(/\s+/).filter((w) => w.length >= 3);
export const sharesWord = (title, name) => { const t = words(title); return words(name).some((w) => t.some((x) => x.includes(w) || w.includes(x))); };

// the article to take the photo from, out of the articles near a point (formatversion 2 pages)
export function pick(pages, la, lo, name, maxM) {
  const list = (pages || []).filter((p) => p && p.thumbnail && p.thumbnail.source && p.pageimage && !/^(List of|רשימת)|\(disambiguation\)|\(פירושונים\)/.test(p.title))
    .map((p) => { const c = p.coordinates && p.coordinates[0]; return { p, m: c ? meters(la, lo, c.lat, c.lon) : 1e9 }; })
    .filter((x) => x.m <= maxM).sort((a, b) => a.m - b.m);
  if (name != null) { const hit = list.find((x) => sharesWord(x.p.title, name)); return hit ? hit.p : null; }
  return list.length ? list[0].p : null;
}

const near = (host, la, lo) => getJson(api(host, { generator: 'geosearch', ggscoord: la + '|' + lo, ggsradius: '700', ggslimit: '12', prop: 'pageimages|coordinates', piprop: 'thumbnail|name', pithumbsize: '960', pilicense: 'free' }));
const clean = (u) => String(u || '').replace(/\?utm_[^#]*$/, '');

// the credits of several images on one wiki, by file name as the article gave it (underscores)
async function credits(host, files) {
  const out = new Map(); if (!files.length) return out;
  const j = await getJson(api(host, { titles: files.map((f) => 'File:' + f).join('|'), prop: 'imageinfo', iiprop: 'extmetadata|url', iiextmetadatafilter: 'Artist|LicenseShortName' }));
  const q = (j && j.query) || {}, back = new Map();
  for (const n of q.normalized || []) back.set(n.to, n.from);
  for (const pg of q.pages || []) {
    const c = creditOf(pg.imageinfo && pg.imageinfo[0]); if (!c) continue;
    const orig = (back.get(pg.title) || pg.title).replace(/^File:/, '');
    out.set(orig, c); out.set(orig.replace(/ /g, '_'), c);
  }
  return out;
}

const photoOf = (host, p, c) => ({ src: clean(p.thumbnail.source), w: p.thumbnail.width, h: p.thumbnail.height, title: p.title, page: 'https://' + host + '/wiki/' + encodeURIComponent(p.title.replace(/ /g, '_')), by: c.by, license: c.license, file: c.file });

// one place: its photo with credit, or null
export async function photoNear(la, lo, name) {
  const he = name ? await near('he.wikipedia.org', la, lo) : null;
  let host = 'he.wikipedia.org', p = he && pick(he.query && he.query.pages, la, lo, name, 700);
  if (!p) { const en = await near('en.wikipedia.org', la, lo); host = 'en.wikipedia.org'; p = en && (pick(en.query && en.query.pages, la, lo, null, 250) || pick(en.query && en.query.pages, la, lo, null, 700)); }
  if (!p) return null;
  const c = (await credits(host, [p.pageimage])).get(p.pageimage);
  return c ? photoOf(host, p, c) : null;
}

// the destination itself, by its Hebrew name
export async function cityPhoto(name) {
  const host = 'he.wikipedia.org', j = await getJson(api(host, { titles: name, redirects: '1', prop: 'pageimages', piprop: 'thumbnail|name', pithumbsize: '1280', pilicense: 'free' }));
  const p = j && j.query && (j.query.pages || [])[0];
  if (!p || p.missing || !p.thumbnail || !p.pageimage) return null;
  const c = (await credits(host, [p.pageimage])).get(p.pageimage);
  return c ? photoOf(host, p, c) : null;
}

// airports: a city code points at its main airport; the photo is the airport's image on Wikidata (P18, on Commons)
export const AIRPORT = { ROM: 'FCO', LON: 'LHR', PAR: 'CDG', MIL: 'MXP', NYC: 'JFK', TYO: 'HND', BUH: 'OTP', STO: 'ARN', SEL: 'ICN', REK: 'KEF', WAS: 'IAD', CHI: 'ORD', MOW: 'SVO', OSA: 'KIX', SAO: 'GRU', BJS: 'PEK', SHA: 'PVG' };
export async function airportPhoto(code) {
  const iata = AIRPORT[code] || code;
  const wd = (params) => 'https://www.wikidata.org/w/api.php?' + new URLSearchParams({ format: 'json', formatversion: '2', ...params });
  const sr = await getJson(wd({ action: 'query', list: 'search', srsearch: 'haswbstatement:P238=' + iata, srlimit: '3' }));
  const q = sr && sr.query && sr.query.search && sr.query.search[0] && sr.query.search[0].title; if (!q) return null;
  const en = await getJson(wd({ action: 'wbgetentities', ids: q, props: 'claims|labels', languages: 'he|en' }));
  const e = en && en.entities && en.entities[q], c = e && e.claims && e.claims.P18 && e.claims.P18[0], file = c && c.mainsnak && c.mainsnak.datavalue && c.mainsnak.datavalue.value;
  if (!file) return null;
  const j = await getJson(api('commons.wikimedia.org', { titles: 'File:' + file, prop: 'imageinfo', iiprop: 'extmetadata|url', iiurlwidth: '1280', iiextmetadatafilter: 'Artist|LicenseShortName' }));
  const pg = j && j.query && (j.query.pages || [])[0], ii = pg && pg.imageinfo && pg.imageinfo[0], cr = creditOf(ii);
  if (!cr || !ii.thumburl) return null;
  const name = (e.labels && ((e.labels.he && e.labels.he.value) || (e.labels.en && e.labels.en.value))) || iata;
  return { src: clean(ii.thumburl), w: ii.thumbwidth, h: ii.thumbheight, title: name, page: 'https://www.wikidata.org/wiki/' + q, by: cr.by, license: cr.license, file: cr.file, iata };
}

const json = (o, status = 200, cache = 'no-store') => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': cache } });
async function kept(key, make, ttl) {
  const c = typeof caches !== 'undefined' ? caches.default : null, req = new Request('https://go.hania360.com/__photo/v2/' + encodeURIComponent(key));
  if (c) { const hit = await c.match(req); if (hit) return hit.json(); }
  const v = await make();
  if (c) await c.put(req, new Response(JSON.stringify(v), { headers: { 'cache-control': 'public, max-age=' + (v ? ttl : 3 * 86400) } }));
  return v;
}

// GET /api/photos?p=la,lo,name|la,lo,name&city=רומא
export async function photosApi(req) {
  const url = new URL(req.url);
  const pts = (url.searchParams.get('p') || '').split('|').slice(0, MAX_POINTS).map((s) => { const [a, b, ...n] = s.split(','); return { la: +a, lo: +b, n: n.join(',').slice(0, 60) }; })
    .filter((x) => Number.isFinite(x.la) && Number.isFinite(x.lo) && Math.abs(x.la) <= 90 && Math.abs(x.lo) <= 180);
  const city = (url.searchParams.get('city') || '').trim().slice(0, 60);
  const air = (url.searchParams.get('air') || '').toUpperCase().split(',').filter((x) => /^[A-Z]{3}$/.test(x)).slice(0, 4);
  if (!pts.length && !city && !air.length) return json({ error: 'no places' }, 400);
  const month = 30 * 86400;
  const photos = await Promise.all(pts.map((x) => kept('p:' + x.la.toFixed(4) + ',' + x.lo.toFixed(4) + ':' + x.n, () => photoNear(x.la, x.lo, x.n), month)));
  const cp = city ? await kept('c:' + city, () => cityPhoto(city), month) : null;
  const airs = {};
  for (const a of air) airs[a] = await kept('a:' + a, () => airportPhoto(a), month);
  return json({ photos, city: cp, air: airs }, 200, 'public, max-age=86400');
}

// GET /api/img?u=<a Wikimedia image>: the same picture from our own address, so the trip video can draw it
export async function imgApi(req) {
  const u = new URL(req.url).searchParams.get('u') || '';
  let t; try { t = new URL(u); } catch { return new Response('bad', { status: 400 }); }
  if (t.protocol !== 'https:' || !/(^|\.)wikimedia\.org$/.test(t.hostname)) return new Response('bad', { status: 400 });
  const r = await fetch(t.href, { headers: UA, cf: { cacheTtl: 30 * 86400, cacheEverything: true } });
  if (!r.ok || !/^image\//.test(r.headers.get('content-type') || '')) return new Response('not found', { status: 404 });
  return new Response(r.body, { headers: { 'content-type': r.headers.get('content-type'), 'cache-control': 'public, max-age=2592000', 'access-control-allow-origin': '*' } });
}
