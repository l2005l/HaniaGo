// Server-rendered destination pages, so search engines have real text to read.
import { BUILTIN } from './builtin.js';
import { GUIDE } from './guide.js';

const SITE = 'https://go.hania360.com';
const LASTMOD = '2026-12-28';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const slugOf = (k) => BUILTIN[k].en.toLowerCase().replace(/[^a-z]+/g, '-');
export const PAGES = Object.fromEntries(Object.keys(BUILTIN).map((k) => [slugOf(k), k]));
const nis = (n) => '₪' + Math.round(n).toLocaleString('en-US');
const who = { kids: 'לילדים', all: 'לכל המשפחה', adults: 'למבוגרים ולילדים גדולים' };

const CSS = `:root{--bg:#F1F4F9;--surface:#fff;--ink:#0E1E33;--muted:#5A6A80;--line:#DDE4EE;--sea:#1B4F8F;--sun:#FFB23F;--night:#0F2A4D}
@media (prefers-color-scheme:dark){:root{--bg:#0B1626;--surface:#13233A;--ink:#E6EDF8;--muted:#9DB0C8;--line:#24395A;--sea:#7FB0F0}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font-family:'Assistant','Arial Hebrew',Arial,sans-serif;font-size:17px;line-height:1.6}
.w{max-width:680px;margin:0 auto;padding:20px 16px 60px}h1{font-size:30px;line-height:1.2;margin:8px 0 12px}h2{font-size:22px;margin:28px 0 10px}h3{font-size:18px;margin:0 0 4px}
p{margin:0 0 12px}a{color:var(--sea)}.m{color:var(--muted);font-size:15px}.c{background:var(--surface);border:1px solid var(--line);border-radius:14px;padding:14px;margin:0 0 12px}
.t{display:inline-block;font-size:13px;font-weight:600;padding:2px 9px;border-radius:99px;background:var(--bg);margin-inline-end:6px}
.b{display:block;text-align:center;background:var(--sea);color:#fff;font-weight:700;font-size:18px;padding:14px;border-radius:14px;text-decoration:none;margin:20px 0}
@media (prefers-color-scheme:dark){.b{color:#0B1626}}ol{padding-inline-start:22px}li{margin-bottom:6px}.logo{font-weight:800;font-size:20px;text-decoration:none;color:var(--ink)}.logo span{color:var(--sun)}
.logo{display:inline-flex;align-items:center;gap:8px;direction:ltr;font-family:'Rubik','Assistant',Arial,sans-serif}
.logo::before{content:"";width:28px;height:28px;border-radius:8px;background:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 40 40'%3E%3Crect width='40' height='40' rx='11' fill='%230F2A4D'/%3E%3Cpath d='M9 20.5 30 11l-6.5 19-4.2-7.6L9 20.5Z' fill='%23fff'/%3E%3Ccircle cx='29.5' cy='28.5' r='3.5' fill='%23FFB23F'/%3E%3C/svg%3E") center/cover}
h1,h2,h3{font-family:'Rubik','Assistant',Arial,sans-serif;letter-spacing:-.01em}
.q h3{font-size:17px;margin:14px 0 4px}.rel a{display:inline-block;margin:0 0 8px 12px}
.c{box-shadow:0 1px 0 rgba(14,30,51,.04),0 8px 24px rgba(14,30,51,.06)}`;

function shell(title, desc, path, body, ld = '') {
  return `<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#0F2A4D"><title>${esc(title)}</title><meta name="description" content="${esc(desc)}"><link rel="canonical" href="${SITE}${path}"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:type" content="article"><meta property="og:image" content="${SITE}/og.jpg"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image"><meta property="og:url" content="${SITE}${path}"><link rel="icon" href="/favicon.ico"><link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Rubik:wght@600;700;800&family=Assistant:wght@400;600;700;800&display=swap" rel="stylesheet"><style>${CSS}</style>${ld}</head><body><div class="w"><a class="logo" href="/">Hania<span>Go</span></a>${body}<p class="m">המחירים, הגילים וזמני הביקור בעמוד הם הערכה לתכנון. לפני שמזמינים כדאי לבדוק שעות פתיחה ומחירים מול המקום עצמו. · <a href="/d">כל היעדים</a> · <a href="/">תכנון טיול ב-HaniaGo</a></p></div></body></html>`;
}

/* a simple day plan: the days in the middle get two places each, close to each other */
export function sampleDays(d, nights) {
  const km = (a, b) => { const r = Math.PI / 180, x = (b.lo - a.lo) * r * Math.cos((a.la + b.la) / 2 * r), y = (b.la - a.la) * r; return Math.sqrt(x * x + y * y) * 6371; };
  const left = d.at.filter((x) => x.who !== 'adults').concat(d.at.filter((x) => x.who === 'adults')), days = [];
  for (let i = 0; i <= nights && left.length; i++) {
    const first = left.shift(), day = [first];
    if (i > 0 && i < nights && left.length) { let b = 0; left.forEach((x, j) => { if (km(first, x) < km(first, left[b])) b = j; }); day.push(left.splice(b, 1)[0]); }
    days.push(day);
  }
  return days;
}

export function destPage(slug) {
  const k = PAGES[slug]; if (!k) return null;
  const d = BUILTIN[k], nights = d.abroad ? 4 : 2, free = d.at.filter((x) => !x.a && !x.c), small = d.at.filter((x) => x.min <= 3 && x.who !== 'adults');
  const title = `${d.n} עם ילדים: מה לעשות ומסלול ל-${nights + 1} ימים`;
  const desc = `${d.at.length} מקומות ב${d.n} שמתאימים למשפחות, עם גיל מומלץ, טיפ לכל מקום, ${free.length} מקומות בחינם, ומסלול מוצע לכל יום.`;
  const item = (x) => `<div class="c"><h3>${esc(x.n)}</h3><p><span class="t">${who[x.who]}</span>${x.min ? `<span class="t">מגיל ${x.min}</span>` : ''}<span class="t">${x.a || x.c ? `מבוגר ${nis(x.a)}, ילד ${x.c ? nis(x.c) : 'חינם'}` : 'כניסה חופשית'}</span></p><p>${esc(x.rec)}.${x.note ? ` כדאי לדעת: ${esc(x.note)}.` : ''}</p></div>`;
  const days = sampleDays(d, nights);
  const body = `<h1>${esc(title)}</h1>
<p>${d.abroad ? `טיסה ישירה מתל אביב ל${esc(d.n)} אורכת בערך ${Math.floor(d.dur / 60)} שעות${d.dur % 60 ? ` ו-${d.dur % 60} דקות` : ''}.` : `${esc(d.n)} מתאימה לחופשה קצרה בארץ, בלי טיסה.`} ריכזנו כאן ${d.at.length} מקומות שמתאימים למשפחות, עם הגיל שממנו כדאי להגיע, טיפ מעשי לכל מקום ומחיר כניסה משוער.</p>
<a class="b" href="/?from=page&dest=${k}">לתכנן טיול ל${esc(d.n)} לפי הגילים שלכם</a>
<h2>מסלול מוצע ל-${nights + 1} ימים</h2>
<ol>${days.map((day, i) => `<li><strong>יום ${i + 1}${i === 0 ? ' (הגעה)' : i === nights ? ' (חזרה)' : ''}:</strong> ${day.map((x) => esc(x.n)).join(', ואחר כך ')}.</li>`).join('')}</ol>
<p class="m">זו נקודת פתיחה. ב-HaniaGo המסלול מותאם לגיל של כל ילד, ולכל יום יש זמני נסיעה, עלות וניווט מוכן.</p>
${small.length ? `<h2>לילדים קטנים</h2><p>${small.map((x) => esc(x.n)).join(', ')} מתאימים גם לפעוטות ולילדי גן.</p>` : ''}
${free.length ? `<h2>מה אפשר לעשות ב${esc(d.n)} בחינם</h2><p>${free.map((x) => esc(x.n)).join(', ')}.</p>` : ''}
<h2>כל המקומות</h2>${d.at.map(item).join('')}
<h2>כמה זה עולה</h2><p>${d.abroad ? `טיסה הלוך ושוב עולה בדרך כלל סביב ${nis(d.fl)} לאדם, ומלון משפחתי במרכז סביב ${nis(d.hotelP)} ללילה.` : `מלון משפחתי עולה סביב ${nis(d.hotelP)} ללילה.`} כניסה לכל המקומות בתשלום שבעמוד, לשני מבוגרים ושני ילדים, מסתכמת בכ-${nis(d.at.reduce((t, x) => t + x.a * 2 + x.c * 2, 0))}.</p>
<a class="b" href="/?from=page&dest=${k}">לבנות את המסלול שלכם ל${esc(d.n)}</a>${guideHtml(k, d, small)}${related(k)}`;
  return shell(title, desc, '/d/' + slug, body, ld(k, d, slug, title, desc, small));
}

function faqs(k, d, small) {
  const g = GUIDE[k] || {}, out = [];
  if (g.season) out.push([`מתי הכי כדאי לטוס ל${d.n} עם ילדים?`.replace('לטוס', d.abroad ? 'לטוס' : 'לנסוע'), g.season]);
  if (small.length) out.push([`מה מתאים ב${d.n} לילדים קטנים?`, small.slice(0, 5).map((x) => x.n).join(', ') + ' מתאימים גם לפעוטות ולילדי גן.']);
  if (d.abroad) out.push([`כמה זמן הטיסה מתל אביב ל${d.n}?`, `טיסה ישירה אורכת בערך ${Math.floor(d.dur / 60)} שעות${d.dur % 60 ? ` ו-${d.dur % 60} דקות` : ''}.`]);
  if (g.money) out.push(['באיזה מטבע משלמים?', g.money]);
  if (g.power) out.push(['צריך מתאם לשקע חשמל?', g.power]);
  if (g.kosher) out.push(['יש אוכל כשר?', g.kosher + ' הרשימות משתנות, אז כדאי לבדוק לפני הטיסה.']);
  return out;
}
function guideHtml(k, d, small) {
  const g = GUIDE[k]; if (!g) return '';
  const f = faqs(k, d, small);
  return (g.tips && g.tips.length ? `<h2>טיפים למשפחות ב${esc(d.n)}</h2><ul>${g.tips.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : '')
    + (f.length ? `<h2>שאלות נפוצות</h2><div class="q">${f.map(([q, a]) => `<h3>${esc(q)}</h3><p>${esc(a)}</p>`).join('')}</div>` : '');
}
function related(k) {
  const d = BUILTIN[k], same = Object.entries(PAGES).filter(([, x]) => x !== k && !!BUILTIN[x].abroad === !!d.abroad).slice(0, 6);
  return same.length ? `<h2>${d.abroad ? 'עוד יעדים בחו״ל' : 'עוד יעדים בארץ'}</h2><p class="rel">${same.map(([s, x]) => `<a href="/d/${s}">${esc(BUILTIN[x].n)} עם ילדים</a>`).join('')}</p>` : '';
}
function ld(k, d, slug, title, desc, small) {
  const f = faqs(k, d, small), j = (o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`;
  return j({ '@context': 'https://schema.org', '@type': 'TouristDestination', name: d.n, description: desc, url: SITE + '/d/' + slug, touristType: 'משפחות עם ילדים', includesAttraction: d.at.slice(0, 12).map((x) => ({ '@type': 'TouristAttraction', name: x.n, geo: { '@type': 'GeoCoordinates', latitude: x.la, longitude: x.lo } })) })
    + (f.length ? j({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: f.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) }) : '');
}

export function indexPage(more = {}) {
  const card = (slug, d) => `<div class="c"><h3><a href="/d/${slug}">${esc(d.n)} עם ילדים</a></h3><p class="m">${d.at.length} מקומות · ${d.abroad ? 'חו״ל' : 'בארץ'}</p></div>`;
  const extra = Object.entries(more).sort((a, b) => a[1].n.localeCompare(b[1].n, 'he'));
  const body = `<h1>יעדים לטיול משפחתי</h1><p>לכל יעד: מקומות שמתאימים לילדים, גיל מומלץ, מה אפשר לעשות בחינם, ומסלול מוצע לכל יום.</p><div class="c"><h3><a href="/d/pesach-2027-abroad">פסח 2027 בחו״ל עם ילדים</a> · <a href="/d/pesach-2027-israel">פסח 2027 בארץ</a></h3><p class="m">חופשת פסח: 13 עד 28 באפריל 2027</p></div>${Object.entries(PAGES).map(([slug, k]) => card(slug, BUILTIN[k])).join('')}${extra.length ? `<h2>עוד יעדים בחו״ל</h2>${extra.filter(([, d]) => d.abroad).map(([s, d]) => card(s, d)).join('')}<h2>עוד יעדים בארץ</h2>${extra.filter(([, d]) => !d.abroad).map(([s, d]) => card(s, d)).join('')}` : ''}<a class="b" href="/?from=page">לתכנן טיול לכל יעד אחר</a>`;
  return shell('יעדים לטיול משפחתי עם ילדים | HaniaGo', 'מסלולים ומקומות לטיול משפחתי בארץ ובחו״ל, לפי גיל הילדים.', '/d', body);
}

export function sitemap(more = {}) {
  const urls = ['/', '/d', '/d/pesach-2027-abroad', '/d/pesach-2027-israel'].concat(Object.keys(PAGES).map((s) => '/d/' + s), Object.keys(more).map((s) => '/d/' + s));
  return '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' + urls.map((u) => `<url><loc>${SITE}${u}</loc><lastmod>${LASTMOD}</lastmod></url>`).join('') + '</urlset>';
}

/* ---- pages for destinations built by people in the app (stored in D1), only the solid ones ---- */
const kmOf = (a, b) => { const r = Math.PI / 180, x = (b.lo - a.lo) * r * Math.cos((a.la + b.la) / 2 * r), y = (b.la - a.la) * r; return Math.sqrt(x * x + y * y) * 6371; };
export const slugEn = (en) => String(en || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z]+/g, '-').replace(/^-|-$/g, '');
const MORE = new WeakMap();
export function cleanBuilt(d) {
  if (!d || !d.en || !d.hotel || !Array.isArray(d.at)) return null;
  const lim = d.abroad ? 30 : 25, at = d.at.filter((x) => x && x.n && Number.isFinite(+x.la) && Number.isFinite(+x.lo) && kmOf(d.hotel, x) <= lim);
  if (at.length < 6) return null;
  return { n: d.n, en: d.en, code: d.code || '', abroad: !!d.abroad, dur: +d.dur || 0, fl: +d.fl || 0, hotelP: (d.hotel && +d.hotel.p) || 0, at: at.slice(0, 14).map((x) => ({ n: x.n, who: x.who in who ? x.who : 'all', min: +x.min || 0, a: +x.a || 0, c: +x.c || 0, rec: x.rec || '', la: +x.la, lo: +x.lo, adv: !!x.adv })) };
}
export async function morePages(env) {
  const hit = MORE.get(env.DB); if (hit && Date.now() - hit.at < 10 * 60e3) return hit.v;
  const out = {};
  try {
    const rows = (await env.DB.prepare("SELECT k,json FROM dests WHERE k LIKE 'code:%' OR k LIKE 'il:%'").all()).results || [];
    for (const r of rows) {
      let d; try { d = cleanBuilt(JSON.parse(r.json)); } catch { continue; }
      if (!d) continue;
      const s = slugEn(d.en); if (!s || PAGES[s] || s.startsWith('pesach')) continue;
      if (!out[s] || out[s].at.length < d.at.length) out[s] = d;
    }
  } catch (e) { /* no table in tests */ }
  MORE.set(env.DB, { v: out, at: Date.now() });
  return out;
}
export function builtPage(slug, d) {
  const nights = d.abroad ? 4 : 2, free = d.at.filter((x) => !x.a && !x.c), small = d.at.filter((x) => x.min <= 3 && x.who !== 'adults'), adv = d.at.filter((x) => x.adv);
  const title = `${d.n} עם ילדים: מה לעשות ומסלול ל-${nights + 1} ימים`;
  const desc = `${d.at.length} מקומות ב${d.n} לטיול משפחתי: גיל מומלץ, מה בחינם, ומסלול מוצע לכל יום.`;
  const go = `/?from=page&dq=${encodeURIComponent(d.n)}${d.code ? '&dc=' + d.code : ''}${d.abroad ? '' : '&dil=1'}`;
  const item = (x) => `<div class="c"><h3>${esc(x.n)}</h3><p><span class="t">${who[x.who]}</span>${x.min ? `<span class="t">מגיל ${x.min}</span>` : ''}<span class="t">${x.a || x.c ? `מבוגר כ-${nis(x.a)}${x.c ? `, ילד כ-${nis(x.c)}` : ''}` : 'כניסה חופשית'}</span>${x.adv ? '<span class="t">כדאי להזמין מראש</span>' : ''}</p>${x.rec ? `<p>${esc(x.rec)}.</p>` : ''}</div>`;
  const days = sampleDays(d, nights);
  const f = [];
  if (d.abroad && d.dur) f.push([`כמה זמן הטיסה מתל אביב ל${d.n}?`, `בערך ${Math.floor(d.dur / 60)} שעות${d.dur % 60 ? ` ו-${d.dur % 60} דקות` : ''}, תלוי בחברה ובקונקשן.`]);
  if (small.length) f.push([`מה מתאים ב${d.n} לילדים קטנים?`, small.slice(0, 5).map((x) => x.n).join(', ') + '.']);
  if (free.length) f.push([`מה אפשר לעשות ב${d.n} בחינם?`, free.slice(0, 6).map((x) => x.n).join(', ') + '.']);
  if (adv.length) f.push(['למה כדאי להזמין כרטיסים מראש?', adv.map((x) => x.n).join(', ') + '. בעונה עמוסה התורים שם ארוכים.']);
  const body = `<h1>${esc(title)}</h1>
<p>${d.abroad ? `${esc(d.n)} ליעד משפחתי בחו״ל.` : `${esc(d.n)} לחופשה קצרה בארץ.`} ריכזנו ${d.at.length} מקומות, עם הגיל שממנו כדאי להגיע ומחיר כניסה משוער.</p>
<a class="b" href="${go}">לתכנן טיול ל${esc(d.n)} לפי הגילים שלכם</a>
<h2>מסלול מוצע ל-${nights + 1} ימים</h2>
<ol>${days.map((day, i) => `<li><strong>יום ${i + 1}${i === 0 ? ' (הגעה)' : i === nights ? ' (חזרה)' : ''}:</strong> ${day.map((x) => esc(x.n)).join(', ואחר כך ')}.</li>`).join('')}</ol>
<h2>המקומות</h2>${d.at.map(item).join('')}
${f.length ? `<h2>שאלות נפוצות</h2><div class="q">${f.map(([q, a]) => `<h3>${esc(q)}</h3><p>${esc(a)}</p>`).join('')}</div>` : ''}
<p class="m">רשימת המקומות בעמוד הזה נאספה אוטומטית, והמחירים בה משוערים. לפני שנוסעים כדאי לבדוק שעות ומחירים באתר של כל מקום.</p>
<a class="b" href="${go}">לבנות את המסלול שלכם ל${esc(d.n)}</a>
<h2>${d.abroad ? 'יעדים מוכנים בחו״ל' : 'יעדים מוכנים בארץ'}</h2><p class="rel">${Object.entries(PAGES).filter(([, k]) => !!BUILTIN[k].abroad === d.abroad).map(([s, k]) => `<a href="/d/${s}">${esc(BUILTIN[k].n)} עם ילדים</a>`).join('')}<a href="/d">כל היעדים</a></p>`;
  const j = (o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`;
  const ld = j({ '@context': 'https://schema.org', '@type': 'TouristDestination', name: d.n, description: desc, url: SITE + '/d/' + slug, touristType: 'משפחות עם ילדים', includesAttraction: d.at.map((x) => ({ '@type': 'TouristAttraction', name: x.n, geo: { '@type': 'GeoCoordinates', latitude: x.la, longitude: x.lo } })) })
    + (f.length ? j({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: f.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) }) : '');
  return shell(title, desc, '/d/' + slug, body, ld);
}

/* ---- Passover 2027 (school vacation 13-28.4.2027, Seder on 21.4 evening) ---- */
export function pesachPage(kind, more = {}) {
  const ab = kind === 'abroad', path = '/d/pesach-2027-' + kind;
  const title = ab ? 'פסח 2027 בחו״ל עם ילדים: תאריכים, יעדים ומה לסגור עכשיו' : 'פסח 2027 בארץ עם ילדים: תאריכים, יעדים ומה כדאי לדעת';
  const desc = ab ? 'חופשת פסח תשפ״ז: 13 עד 28 באפריל 2027. יעדים מומלצים למשפחות, מתי להזמין טיסה, ליל סדר בחו״ל ואוכל כשר לפסח.' : 'חופשת פסח תשפ״ז: 13 עד 28 באפריל 2027. יעדים מומלצים בארץ, איך להימנע מעומסים בחול המועד, ומסלולים מוכנים.';
  const pick = (keys) => keys.map((k) => Object.entries(PAGES).find(([, x]) => x === k)).filter(Boolean).map(([s, k]) => `<a href="/d/${s}">${esc(BUILTIN[k].n)} עם ילדים</a>`);
  const moreAb = ['prague', 'barcelona', 'paris', 'vienna', 'london', 'lisbon', 'larnaca', 'batumi'].filter((s) => more[s]).map((s) => `<a href="/d/${s}">${esc(more[s].n)} עם ילדים</a>`);
  const go = ab ? '/?from=pesach&date=2027-04-14&nights=5' : '/?from=pesach&date=2027-04-23&nights=2&il=1';
  const dates = `<table style="width:100%;border-collapse:collapse"><tbody>${[['יציאה לחופשה', 'יום שלישי, 13 באפריל 2027'], ['ערב פסח וליל הסדר', 'יום רביעי, 21 באפריל 2027'], ['חג ראשון', 'יום חמישי, 22 באפריל 2027'], ['חול המועד', '23 עד 27 באפריל 2027'], ['שביעי של פסח', 'יום רביעי, 28 באפריל 2027'], ['חזרה ללימודים', 'יום חמישי, 29 באפריל 2027']].map(([a, b]) => `<tr><td style="padding:6px 0;border-bottom:1px solid var(--line)"><b>${a}</b></td><td style="padding:6px 0;border-bottom:1px solid var(--line)">${b}</td></tr>`).join('')}</tbody></table><p class="m">לפי לוח החופשות של משרד החינוך לשנת תשפ״ז. בגנים ובמסגרות פרטיות התאריכים יכולים להיות שונים.</p>`;
  const body = ab ? `<h1>${esc(title)}</h1>
<p>חופשת פסח היא שבועיים שלמים בלי לימודים, ולכן זו אחת התקופות העמוסות והיקרות לטוס בהן. מי שסוגר מוקדם, בדרך כלל עד סוף ינואר או פברואר, משלם פחות ומוצא יותר טיסות ישירות.</p>
<h2>התאריכים</h2>${dates}
<h2>שתי דרכים לחלק את החופשה</h2>
<p><strong>לפני החג:</strong> טסים ב-13 או ב-14 באפריל וחוזרים לפני ליל הסדר ב-21 באפריל. עושים את הסדר בבית, והמחירים לפני החג נמוכים יותר מבחול המועד.</p>
<p><strong>סדר בחו״ל:</strong> טסים לפני החג ונשארים עד אחריו. בהרבה ערים יש בית חב״ד שעורך ליל סדר פתוח לתיירים, וצריך להירשם אליו מראש. כדאי לבדוק מראש מלונות או דירות עם מטבח, וחנויות שמוכרות מוצרים כשרים לפסח.</p>
<h2>יעדים שמתאימים לאפריל</h2>
<p>באפריל באירופה כבר אביבי: בערך 15 עד 22 מעלות ברומא ובאתונה, וקריר יותר בבודפשט, בפראג ובווינה. זה מזג אוויר טוב לטיולי עיר עם ילדים, בלי החום של הקיץ.</p>
<p class="rel">${pick(['rome', 'athens', 'budapest']).concat(moreAb).join('')}</p>
<h2>מה לסגור עכשיו</h2>
<ul><li>טיסות: זה הדבר שמתייקר הכי מהר לקראת החג.</li><li>דרכונים לילדים: לבדוק תוקף, כי הרבה מדינות דורשות דרכון בתוקף לפחות שלושה או שישה חודשים.</li><li>ליל סדר בחו״ל: הרשמה מראש בבית חב״ד או במלון שעורך סדר.</li><li>אטרקציות עם תורים ארוכים: כרטיסים מראש, כי באפריל מגיעים גם תיירים מכל אירופה לחופשת אביב.</li><li>ביטוח נסיעות וחבילת גלישה.</li></ul>
<a class="b" href="${go}">לתכנן טיול לפסח לפי הגילים שלכם</a>
<p class="m">רוצים להישאר בארץ? <a href="/d/pesach-2027-israel">פסח 2027 בארץ עם ילדים</a></p>`
  : `<h1>${esc(title)}</h1>
<p>בחול המועד פסח כל הארץ בחופש, והאתרים הפופולריים מתמלאים כבר בבוקר. עם קצת תכנון מראש אפשר ליהנות בלי לעמוד בתורים.</p>
<h2>התאריכים</h2>${dates}
<h2>איך להימנע מהעומסים</h2>
<ul><li>מגיעים לאתרים עם הפתיחה, ובצהריים עוברים למקום פחות מוכר.</li><li>באתרים של רשות הטבע והגנים ובאטרקציות גדולות כדאי להזמין כניסה מראש בחול המועד. לפעמים זו חובה.</li><li>ימי החופשה לפני החג, 13 עד 20 באפריל, עמוסים פחות מחול המועד.</li><li>צימרים ומלונות לחול המועד נתפסים מוקדם. כדאי לסגור כבר עכשיו.</li><li>הרבה מסעדות ובתי קפה סגורים בפסח או מוכרים רק כשר לפסח. כדאי לבדוק לפני שיוצאים.</li></ul>
<h2>יעדים בארץ</h2>
<p>באפריל עדיין נעים בצפון ובמרכז, ובמדבר ובאילת כבר חם בצהריים. לטיולי מים בצפון כדאי לבדוק מראש שהמסלול פתוח.</p>
<p class="rel">${pick(['galil', 'golan', 'jlm', 'deadsea', 'eilat', 'haifa', 'akko', 'telaviv']).join('')}</p>
<a class="b" href="${go}">לתכנן טיול לחול המועד</a>
<p class="m">מעדיפים לטוס? <a href="/d/pesach-2027-abroad">פסח 2027 בחו״ל עם ילדים</a></p>`;
  const ld = `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@type': 'Article', headline: title, description: desc, datePublished: '2026-12-28', dateModified: LASTMOD, inLanguage: 'he' }).replace(/</g, '\\u003c')}</script>`;
  return shell(title, desc, path, body, ld);
}
