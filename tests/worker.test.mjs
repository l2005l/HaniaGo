import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { dueMessage, ilNow, vapidHeader, okEndpoint, cleanTrip } from '../src/push.js';
import worker, { groupReports, mapFlights, matchOffers, cleanDest, looseJson, mapPlaces, cleanNotes, mapGeo, parseMapLink, mapTrain, mapWeather, tripKey, mapSpecial, sumEvents, placeName, coordsInPage, mapWhere, prebuild, runReminders, mapNomCity, nightBuild, budgetAlert } from '../src/worker.js';

function fakeD1() {
  const db = new DatabaseSync(':memory:');
  for (const f of readdirSync(new URL('../migrations/', import.meta.url)).sort()) db.exec(readFileSync(new URL('../migrations/' + f, import.meta.url), 'utf8'));
  const stmt = (sql, args) => ({
    bind: (...a) => stmt(sql, a),
    first: async () => db.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    run: async () => db.prepare(sql).run(...args),
  });
  return { prepare: (sql) => stmt(sql, []), raw: db };
}
const dev = (n) => `0000000${n}-0000-4000-8000-000000000000`;
const call = (env, method, path, { device, body, admin } = {}) => {
  const headers = {}; if (device) headers['x-device'] = device; if (admin) headers['x-admin'] = admin;
  return worker.fetch(new Request('https://go.test' + path, { method, headers, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) }), env);
};
const report = (env, device, text, extra = {}) => call(env, 'POST', '/api/reports', { device, body: { dest: 'רומא', place: 'הקולוסיאום', kind: 'warn', text, ...extra } });

test('trip state is saved per device and refuses a missing device id', async () => {
  const env = { DB: fakeD1() };
  assert.equal((await call(env, 'GET', '/api/trip')).status, 400);
  assert.equal((await call(env, 'PUT', '/api/trip', { device: dev(1), body: { dest: 'rome' } })).status, 200);
  assert.equal(JSON.parse((await (await call(env, 'GET', '/api/trip', { device: dev(1) })).json()).state).dest, 'rome');
  assert.equal((await (await call(env, 'GET', '/api/trip', { device: dev(2) })).json()).state, null);
  assert.equal((await call(env, 'PUT', '/api/trip', { device: dev(1), body: 'x'.repeat(70000) })).status, 413);
});

test('a tip is public only after two families report it; the reporter sees their own', async () => {
  const env = { DB: fakeD1() };
  assert.equal((await report(env, dev(1), 'תור של שעה')).status, 200);
  const q = '/api/reports?dest=' + encodeURIComponent('רומא');
  assert.equal((await (await call(env, 'GET', q, { device: dev(3) })).json()).groups.length, 0);
  const mine = (await (await call(env, 'GET', q, { device: dev(1) })).json()).groups;
  assert.equal(mine.length, 1); assert.equal(mine[0].ver, false); assert.equal(mine[0].mine, true);
  await report(env, dev(2), 'תור ארוך מאוד');
  const all = (await (await call(env, 'GET', q, { device: dev(3) })).json()).groups;
  assert.equal(all.length, 1); assert.equal(all[0].cnt, 2); assert.equal(all[0].ver, true);
});

test('the same family reporting the same topic twice counts once', async () => {
  const env = { DB: fakeD1() };
  await report(env, dev(1), 'תור'); await report(env, dev(1), 'תור שוב');
  assert.equal(env.DB.raw.prepare('SELECT COUNT(*) AS c FROM reports').get().c, 1);
});

test('a family is limited to five reports a day', async () => {
  const env = { DB: fakeD1() };
  for (let i = 0; i < 5; i++) assert.equal((await report(env, dev(1), 'טיפ ' + i, { place: 'מקום ' + i })).status, 200);
  assert.equal((await report(env, dev(1), 'עוד אחד', { place: 'מקום 9' })).status, 429);
});

test('feedback the model marks as useless is not stored', async () => {
  const env = { DB: fakeD1(), AI: { run: async () => ({ response: '{"skip":true}' }) } };
  assert.equal((await report(env, dev(1), 'היה כיף')).status, 422);
  assert.equal(env.DB.raw.prepare('SELECT COUNT(*) AS c FROM reports').get().c, 0);
});

test('the editor queue needs the admin key, and approval publishes a single report', async () => {
  const env = { DB: fakeD1(), ADMIN_KEY: 'secret' };
  await report(env, dev(1), 'תור של שעה');
  assert.equal((await call(env, 'GET', '/api/admin/queue', { admin: 'wrong' })).status, 403);
  assert.equal((await call(env, 'GET', '/api/admin/queue')).status, 403);
  const { queue } = await (await call(env, 'GET', '/api/admin/queue', { admin: 'secret' })).json();
  assert.equal(queue.length, 1);
  assert.equal((await call(env, 'POST', '/api/admin/approve', { body: { ids: queue[0].ids, status: 'yes' } })).status, 403);
  await call(env, 'POST', '/api/admin/approve', { admin: 'secret', body: { ids: queue[0].ids, status: 'yes' } });
  const g = (await (await call(env, 'GET', '/api/reports?dest=' + encodeURIComponent('רומא'), { device: dev(9) })).json()).groups;
  assert.equal(g.length, 1); assert.equal(g[0].ok, true);
});

test('twenty wrong editor passwords lock the editor area for the day, even for the right one', async () => {
  const env = { DB: fakeD1(), ADMIN_KEY: 'secret' };
  for (let i = 0; i < 20; i++) assert.equal((await call(env, 'GET', '/api/admin/queue', { admin: 'guess' + i })).status, 403);
  assert.equal((await call(env, 'GET', '/api/admin/queue', { admin: 'secret' })).status, 429);
});

test('rejected and year-old reports are dropped', () => {
  const now = Date.now(), row = (o) => ({ place: 'p', kind: 'tip', topic: 't', device: 'a', status: '', ts: now, text: 'x', ...o });
  assert.equal(groupReports([row({ status: 'no' })], 'a', now).length, 0);
  assert.equal(groupReports([row({ ts: now - 366 * 864e5 })], 'a', now).length, 0);
});

test('without provider keys the data endpoints say unavailable instead of failing', async () => {
  const env = { DB: fakeD1() };
  assert.deepEqual(await (await call(env, 'GET', '/api/flights?dest=FCO&date=2026-11-15')).json(), { available: false, reason: 'no_key' });
  assert.equal((await (await call(env, 'GET', '/api/route?flat=32&flng=34&tlat=32.1&tlng=34.9')).json()).available, false);
  assert.equal((await (await call(env, 'GET', '/api/train?flat=32&flng=34&arrive=2030-01-01T08:00:00Z')).json()).available, false);
  assert.equal((await call(env, 'GET', '/api/flights?dest=xx&date=bad')).status, 400);
});

test('route lookups stop at the monthly cap and never call Google past it', async () => {
  const env = { DB: fakeD1(), GOOGLE_KEY: 'k', GOOGLE_MONTHLY_CAP: '2' };
  let calls = 0; const real = globalThis.fetch;
  globalThis.fetch = async () => { calls++; return new Response(JSON.stringify({ routes: [{ duration: '1500s', distanceMeters: 21000 }] })); };
  try {
    const go = (lat) => call(env, 'GET', `/api/route?flat=${lat}&flng=34&tlat=32.5&tlng=34.9`).then((r) => r.json());
    assert.deepEqual((({ available, minutes, km }) => ({ available, minutes, km }))(await go(32.1)), { available: true, minutes: 25, km: 21 });
    await go(32.1); assert.equal(calls, 1, 'second identical lookup is served from cache');
    await go(32.2); assert.equal((await go(32.3)).reason, 'cap'); assert.equal(calls, 2);
  } finally { globalThis.fetch = real; }
});

test('flight rows are mapped and bad rows dropped', () => {
  const f = mapFlights([{ price: 812.4, airline: 'LY', flight_number: 385, departure_at: '2026-11-15T06:10:00+02:00', transfers: 0, duration_to: 215, link: '/search/x' }, { price: 0 }, null]);
  assert.equal(f.length, 1); assert.deepEqual([f[0].price, f[0].dep, f[0].dur, f[0].transfers], [812, '06:10', 215, 0]);
  assert.equal(mapFlights([{ price: 1, departure_at: '2026-11-15T06:10', link: '/search/x?a=1' }], '583460')[0].link, 'https://www.aviasales.com/search/x?a=1&marker=583460&locale=he');
  assert.equal(mapFlights([{ price: 1, departure_at: '2026-11-15T06:10', link: '/s?marker=9' }], '583460')[0].link, 'https://www.aviasales.com/s?marker=9&locale=he');
});

test('the same outbound flight is listed once, at its cheapest price', () => {
  const row = (price) => ({ price, airline: 'W4', flight_number: 6044, departure_at: '2026-11-15T19:35:00+02:00' });
  const f = mapFlights([row(552), row(371), row(622), { ...row(900), flight_number: 1 }]);
  assert.deepEqual(f.map((x) => x.price), [371, 900]);
});

test('offers match attractions by name in either direction', () => {
  const m = matchOffers([{ storeName: 'המצפה התת ימי', label: '10% הנחה', cardName: 'חבר', actionUrl: 'https://x.test/a' }, { storeName: 'ACE', label: 'z' }], ['המצפה התת ימי אילת', 'טיילת וחוף']);
  assert.deepEqual(Object.keys(m), ['המצפה התת ימי אילת']); assert.equal(new URL(m['המצפה התת ימי אילת'][0].url).searchParams.get('store'), 'המצפה התת ימי');
});

test('a generated destination is validated before it is stored', () => {
  assert.equal(cleanDest({ error: true }), null);
  assert.equal(cleanDest({ n: 'x', hotel: { n: 'h', la: 999, lo: 1 }, at: [] }), null);
  const three = [1, 2, 3].map((i) => ({ n: 'נקודה ' + 'אבגדה'[i], la: 25 + i / 100, lo: 55 }));
  const noHotel = cleanDest({ n: 'דובאי', at: three }, { code: 'DXB', la: 25.2, lo: 55.3 });
  assert.deepEqual([noHotel.code, noHotel.abroad, noHotel.hotel.la, noHotel.hotel.n], ['DXB', 1, 25.2, 'מלון משפחתי במרכז העיר']);
  const at = [1, 2, 3].map((i) => ({ n: 'נקודה ' + 'אבגדה'[i], la: 41 + i / 100, lo: 2, who: 'weird', min: '4', a: 10, c: 5, rec: 'r' }));
  const d = cleanDest({ n: 'ברצלונה', en: 'Barcelona', code: 'bcn', abroad: true, hotel: { n: 'h', la: 41.4, lo: 2.1, p: 600 }, at });
  assert.equal(d.code, 'BCN'); assert.equal(d.at[0].who, 'all'); assert.equal(d.at[0].min, 4);
});

test('a built destination is cached, so the model runs once for everyone', async () => {
  let runs = 0; const at = [1, 2, 3].map((i) => ({ n: 'נקודה ' + 'אבגדה'[i], la: 41 + i / 100, lo: 2 }));
  const env = { DB: fakeD1(), AI: { run: async () => { runs++; return { response: JSON.stringify({ n: 'ברצלונה', hotel: { n: 'h', la: 41, lo: 2 }, at }) }; } } };
  await call(env, 'POST', '/api/dest', { device: dev(1), body: { q: 'Barcelona' } });
  const r = await (await call(env, 'POST', '/api/dest', { device: dev(2), body: { q: 'barcelona' } })).json();
  assert.equal(r.dest.n, 'ברצלונה'); assert.equal(runs, 1);
});

test('a model answer wrapped in prose or a code fence still parses', () => {
  assert.deepEqual(looseJson('Here you go:\n```json\n{"n":"x"}\n```'), { n: 'x' });
  assert.equal(looseJson('no json here'), null);
  assert.equal(looseJson('{"n":"cut off'), null);
});

test('a destination that fails once is retried, and the search key is the airport code', async () => {
  let runs = 0; const at = [1, 2, 3].map((i) => ({ n: 'נקודה ' + 'אבגדה'[i], la: 25 + i / 100, lo: 55 }));
  const env = { DB: fakeD1(), AI: { run: async () => (++runs === 1 ? { response: '{"n":"cut' } : { response: JSON.stringify({ n: 'דובאי', at }) }) } };
  const r = await (await call(env, 'POST', '/api/dest', { device: dev(1), body: { q: 'דובאי', code: 'dxb', la: 25.2, lo: 55.3 } })).json();
  assert.equal(r.dest.code, 'DXB'); assert.equal(runs, 2);
  await call(env, 'POST', '/api/dest', { device: dev(2), body: { q: 'Dubai', code: 'DXB' } });
  assert.equal(runs, 2, 'second family gets the stored destination');
});

test('search results keep only cities with an airport code', () => {
  const p = mapPlaces([{ name: 'דובאי', code: 'DXB', country_name: 'איחוד האמירויות', coordinates: { lat: 25.2, lon: 55.3 } }, { name: 'x' }, { name: 'y', code: 'toolong' }]);
  assert.deepEqual(p, [{ name: 'דובאי', code: 'DXB', country: 'איחוד האמירויות', la: 25.2, lo: 55.3 }]);
});

test('a destination asked for as Israeli is stored as domestic, whatever the model says', async () => {
  const at = [1, 2, 3].map((i) => ({ n: 'נקודה ' + 'אבגדה'[i], la: 30.6 + i / 100, lo: 34.8 }));
  const env = { DB: fakeD1(), AI: { run: async () => ({ response: JSON.stringify({ n: 'מצפה רמון', code: 'TLV', abroad: true, at }) }) } };
  const r = await (await call(env, 'POST', '/api/dest', { device: dev(1), body: { q: 'מצפה רמון', il: true } })).json();
  assert.deepEqual([r.dest.abroad, r.dest.code], [0, '']);
});

test('notes keep only the places that were asked about, and a warning needs a reason', () => {
  const out = cleanNotes({ notes: [{ n: 'A', note: 'סגור בחורף', warn: true }, { n: 'B', note: '', warn: true }, { n: 'Z', note: 'x' }] }, ['A', 'B', 'C']);
  assert.deepEqual(out, [{ n: 'A', note: 'סגור בחורף', warn: true }, { n: 'B', note: '', warn: false }, { n: 'C', note: '', warn: false }]);
});
test('map lookup reads both providers, and a Google Maps link gives the pin', () => {
  assert.deepEqual(mapGeo([]), []);
  assert.equal(mapGeo([{ lat: '41.9', lon: '12.49', display_name: 'Hotel' }])[0].la, 41.9);
  assert.equal(mapGeo({ features: [{ geometry: { coordinates: [12.49, 41.9] }, properties: { name: 'H' } }] }, 'photon')[0].lo, 12.49);
  assert.deepEqual(parseMapLink('https://www.google.com/maps/place/X/@47.49,19.05,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d47.4983!4d19.0571'), { la: 47.4983, lo: 19.0571 });
  assert.deepEqual(parseMapLink('https://www.google.com/maps/@47.49,19.05,17z'), { la: 47.49, lo: 19.05 });
  assert.equal(parseMapLink('https://www.google.com/maps/place/X'), null);
});

test('the train answer is the first and last rail step, in Israel time', () => {
  const st = (dep, arr, type, a, b) => ({ transitDetails: { stopDetails: { departureTime: dep, arrivalTime: arr, departureStop: { name: a }, arrivalStop: { name: b } }, transitLine: { vehicle: { type } } } });
  const j = { routes: [{ legs: [{ steps: [{}, st('2026-11-15T04:10:00Z', '2026-11-15T04:30:00Z', 'BUS', 'x', 'y'), st('2026-11-15T05:00:00Z', '2026-11-15T05:40:00Z', 'HEAVY_RAIL', 'חיפה', 'תל אביב'), st('2026-11-15T05:50:00Z', '2026-11-15T06:05:00Z', 'HEAVY_RAIL', 'תל אביב', 'נתב״ג')] }] }] };
  const t = mapTrain(j);
  assert.equal(t.dep, 7 * 60); assert.equal(t.arr, 8 * 60 + 5); assert.equal(t.from, 'חיפה'); assert.equal(t.changes, 1); assert.equal(t.bus, true);
  assert.equal(mapTrain({ routes: [{ legs: [{ steps: [st('2026-11-15T04:10:00Z', '2026-11-15T04:30:00Z', 'BUS', 'x', 'y')] }] }] }), null);
});
test('weather keeps one entry per day and marks the kind', () => {
  const w = mapWeather({ daily: { time: ['a', 'b'], temperature_2m_max: [24.6, 20], temperature_2m_min: [15.2, null], precipitation_probability_max: [70, 10], precipitation_sum: [3.2, 0] } }, 'forecast');
  assert.deepEqual(w.days[0], { hi: 25, lo: 15, rain: 70, mm: 3 }); assert.equal(w.days[1].lo, null);
  assert.equal(mapWeather({ daily: { time: ['a'], temperature_2m_max: [1], temperature_2m_min: [0], precipitation_sum: [0] } }, 'lastyear').days[0].rain, null);
});
test('a shared trip key replaces the device only when it is long enough', () => {
  const rq = (h) => new Request('https://x/api/trip', { headers: h });
  const dev = '11111111-1111-4111-8111-111111111111';
  assert.equal(tripKey(rq({ 'x-device': dev })), dev);
  assert.equal(tripKey(rq({ 'x-device': dev, 'x-trip': 'short' })), dev);
  assert.equal(tripKey(rq({ 'x-device': dev, 'x-trip': 'abcdefghijklmnopqrstuvwxyz012345' })), 't:abcdefghijklmnopqrstuvwxyz012345');
  assert.equal(tripKey(rq({ 'x-trip': 'abcdefghijklmnopqrstuvwxyz012345' })), '');
});

test('club benefits join the offers, matched by alias and marked while unverified', () => {
  const sp = mapSpecial([{ merchant: 'חמת גדר', aliases: ['Hamat Gader'], cardName: 'קרנות השוטרים', benefitType: 'special_price', purchasePrice: 66, verificationStatus: 'needs_verification', sourceUrl: 'https://club.example/x' },
    { merchant: 'AVIS', provider: 'דיסקונט', benefitType: 'charge_discount', benefitValue: 5, verificationStatus: 'verified' }, { merchant: 'x', benefitType: 'other', conditions: '' }]);
  assert.equal(sp.length, 2);
  const m = matchOffers(sp, ['חמת גדר', 'Hamat Gader', 'AVIS']);
  assert.equal(m['חמת גדר'][0].label, 'מחיר מיוחד ₪66'); assert.equal(m['חמת גדר'][0].pending, true); assert.equal(new URL(m['חמת גדר'][0].url).searchParams.get('source'), 'https://club.example/x');
  assert.equal(m['Hamat Gader'].length, 1); assert.equal(m.AVIS[0].label, '5% הנחה'); assert.equal(m.AVIS[0].pending, undefined);
});

test('offers include special benefits with honest verification status and a direct detail link', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async url => new Response(JSON.stringify(String(url).includes('special-benefits') ? {
    benefits: [{ merchant: 'חמת גדר', cardId: 'kranot-hashoter', cardName: 'קרנות השוטרים', benefitType: 'special_price', purchasePrice: null, faceValue: null, benefitValue: null, verificationStatus: 'needs_verification', conditions: 'מחיר מיוחד במועדון', sourceUrl: 'https://official.example/deal' }],
  } : { offers: [{ storeName: 'AVIS', cardId: 'isracard', cardName: 'ישראכרט', label: '13% הנחה' }] }), { headers: { 'content-type': 'application/json' } });
  try {
    const env = { DB: fakeD1() };
    const response = await call(env, 'GET', '/api/offers?names=' + encodeURIComponent('AVIS|חמת גדר'));
    const { offers } = await response.json();
    assert.equal(offers['חמת גדר'][0].pending, true);
    const direct = new URL(offers['חמת גדר'][0].url);
    assert.equal(direct.searchParams.get('store'), 'חמת גדר');
    assert.equal(direct.searchParams.get('card'), 'police');
    assert.equal(direct.searchParams.get('source'), 'https://official.example/deal');
    const regular = new URL(offers.AVIS[0].url);
    assert.equal(regular.searchParams.get('card'), 'isracard');
    assert.equal(regular.searchParams.get('offer'), '13% הנחה');
  } finally { globalThis.fetch = originalFetch; }
});


test('usage events are counted per day and only known names are accepted', async () => {
  const env = { DB: fakeD1() };
  assert.equal((await call(env, 'POST', '/api/ev', { body: { e: 'open' } })).status, 200);
  assert.equal((await call(env, 'POST', '/api/ev', { body: { e: 'open' } })).status, 200);
  assert.equal((await call(env, 'POST', '/api/ev', { body: { e: 'drop table' } })).status, 400);
  const now = Date.parse('2026-10-11T12:00:00Z');
  const s = sumEvents([{ k: 'ev:2026-10-11:open', n: 2 }, { k: 'ev:2026-10-06:open', n: 3 }, { k: 'ev:2026-09-01:open', n: 9 }, { k: 'ev:2026-10-11:start', n: 1 }, { k: 'google:2026-10', n: 5 }], 7, now);
  assert.deepEqual(s, { open: 5, start: 1 });
});

test('a share link without a point still gives the place name, and the page can give the point', () => {
  assert.equal(placeName('https://www.google.com/maps/place/Shuk+Restaurant,+Ermou+120,+Athina+105+54/data=!4m2!3m1!1s0x14a1bd:0x1?utm_source=mapsmobile'), 'Shuk Restaurant, Ermou 120, Athina 105 54');
  assert.equal(placeName('https://www.google.com/maps/@37.9,23.7,15z'), '');
  assert.equal(placeName('https://www.google.com/maps/place/Shuk%2BRestaurant/data=!4m2'), 'Shuk Restaurant');
  assert.deepEqual(coordsInPage('<meta content="https://maps.google.com/maps/api/staticmap?center=37.9781%2C23.7214&zoom=17">'), { la: 37.9781, lo: 23.7214 });
  assert.equal(coordsInPage('<html>nothing</html>'), null);
});

test('a shared view of a trip is stored under a new id and read back by anyone', async () => {
  const env = { DB: fakeD1() }, dev = '11111111-1111-4111-8111-111111111111';
  const r = await (await call(env, 'POST', '/api/share', { device: dev, body: { dest: { n: 'רומא', at: [] }, nights: 3 } })).json();
  assert.match(r.id, /^[a-z0-9]{10}$/);
  assert.equal((await (await call(env, 'GET', '/api/share?id=' + r.id)).json()).trip.nights, 3);
  assert.equal((await call(env, 'GET', '/api/share?id=aaaaaaaaaa')).status, 404);
  assert.equal((await call(env, 'POST', '/api/share', { device: dev, body: { nights: 3 } })).status, 400);
});

test('destination pages are real pages with a plan, and unknown ones are 404', async () => {
  const env = { DB: fakeD1() };
  const r = await call(env, 'GET', '/d/rome'), t = await r.text();
  assert.equal(r.status, 200); assert.match(t, /<h1>רומא עם ילדים/); assert.match(t, /הקולוסיאום/); assert.match(t, /rel="canonical" href="https:\/\/go\.hania360\.com\/d\/rome"/);
  assert.equal((await call(env, 'GET', '/d/nowhere')).status, 404);
  assert.match(await (await call(env, 'GET', '/sitemap.xml')).text(), /\/d\/athens/);
  assert.match(await (await call(env, 'GET', '/robots.txt')).text(), /Sitemap:/);
});

test('a photo location becomes a place name, airports are flagged, and lookups are cached', async () => {
  const env = { DB: fakeD1() }; let calls = 0; const real = globalThis.fetch;
  globalThis.fetch = async () => { calls++; return new Response(JSON.stringify({ category: 'aeroway', name: 'נמל התעופה בן גוריון', address: { aeroway: 'נתב"ג', city: 'לוד', country: 'ישראל', country_code: 'il' } })); };
  try {
    const r = await (await call(env, 'GET', '/api/where?la=32.0052&lo=34.8851')).json();
    assert.equal(r.airport, true); assert.equal(r.name, 'נתב"ג'); assert.equal(r.cc, 'IL');
    await call(env, 'GET', '/api/where?la=32.00521&lo=34.88512'); assert.equal(calls, 1, 'nearby point is served from cache');
    assert.equal((await call(env, 'GET', '/api/where?la=abc&lo=1')).status, 400);
  } finally { globalThis.fetch = real; }
  assert.deepEqual(mapWhere({ name: 'קולוסיאום', category: 'tourism', address: { city: 'רומא', country: 'איטליה', country_code: 'it' } }), { found: true, name: 'קולוסיאום', area: '', city: 'רומא', country: 'איטליה', cc: 'IT', airport: false });
  assert.equal(mapWhere({ error: 'Unable to geocode' }).found, false);
});

test('sharing a link to HaniaGo without the service worker still opens the app with it', async () => {
  const env = { DB: fakeD1() };
  const fd = new FormData(); fd.set('st', 'Shuk'); fd.set('su', 'https://maps.app.goo.gl/abc');
  const r = await worker.fetch(new Request('https://go.hania360.com/share-in', { method: 'POST', body: fd }), env);
  assert.equal(r.status, 303); assert.match(r.headers.get('location'), /^\/\?st=Shuk&su=https/);
  const f2 = new FormData(); f2.append('photos', new File([new Uint8Array([1, 2, 3])], 'a.jpg', { type: 'image/jpeg' }));
  const r2 = await worker.fetch(new Request('https://go.hania360.com/share-in', { method: 'POST', body: f2 }), env);
  assert.equal(r2.headers.get('location'), '/lab/video.html?shared=lost');
});

test('reminders follow the trip calendar in Israel time and are sent once', () => {
  const trip = { dest: 'רומא', abroad: true, date: '2026-11-15', nights: 3, days: [['הקולוסיאום'], ['הוותיקן', 'פיאצה נבונה'], ['גני בורגזה'], []], camOk: false };
  assert.equal(dueMessage(trip, { day: '2026-11-12', hour: 9 }), null);
  assert.equal(dueMessage(trip, { day: '2026-11-12', hour: 10 }).key, 'cam');
  assert.equal(dueMessage({ ...trip, camOk: true }, { day: '2026-11-12', hour: 10 }), null);
  assert.equal(dueMessage(trip, { day: '2026-11-14', hour: 18 }).key, 'pre');
  const n0 = dueMessage(trip, { day: '2026-11-15', hour: 20 });
  assert.equal(n0.key, 'night0'); assert.match(n0.body, /הוותיקן ואחר כך פיאצה נבונה/);
  assert.match(dueMessage(trip, { day: '2026-11-15', hour: 21 }, [], true).body, /צפוי גשם/);
  assert.equal(dueMessage(trip, { day: '2026-11-15', hour: 22 }, ['night0']), null);
  assert.equal(dueMessage(trip, { day: '2026-11-18', hour: 20 }), null, 'no evening note on the way home');
  assert.equal(dueMessage(trip, { day: '2026-11-19', hour: 11 }).url, '/lab/video.html');
  const r = dueMessage({ ...trip, retDep: '14:30' }, { day: '2026-11-18', hour: 8 });
  assert.equal(r.key, 'ret'); assert.match(r.body, /בסביבות 10:30/);
  assert.equal(dueMessage({ ...trip, retDep: '14:30' }, { day: '2026-11-18', hour: 7 }), null, 'not before two hours ahead of leaving');
  assert.deepEqual(ilNow(Date.parse('2026-11-15T18:30:00Z')), { day: '2026-11-15', hour: 20 });
  assert.equal(cleanTrip({ date: 'x', nights: 99 }).nights, 14);
});

test('push endpoints are limited to real push services, and the VAPID token verifies', async () => {
  assert.equal(okEndpoint('https://fcm.googleapis.com/fcm/send/abc'), true);
  assert.equal(okEndpoint('https://web.push.apple.com/abc'), true);
  assert.equal(okEndpoint('https://evil.example/fcm.googleapis.com'), false);
  assert.equal(okEndpoint('http://fcm.googleapis.com/x'), false);
  const env = { DB: fakeD1() };
  const h = await vapidHeader(env, 'https://fcm.googleapis.com/fcm/send/abc', Date.parse('2026-11-15T10:00:00Z'));
  const [, t, k] = h.match(/^vapid t=([^,]+), k=(.+)$/);
  const [hd, pl, sig] = t.split('.'), dec = (x) => Buffer.from(x, 'base64url');
  assert.equal(JSON.parse(dec(pl)).aud, 'https://fcm.googleapis.com');
  const pub = await crypto.subtle.importKey('raw', dec(k), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  assert.equal(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pub, dec(sig), new TextEncoder().encode(hd + '.' + pl)), true);
  assert.equal((await vapidHeader(env, 'https://fcm.googleapis.com/x')).split('k=')[1], k, 'the key pair is made once');
});

test('a subscribed phone is woken for its reminder and then reads it', async () => {
  const env = { DB: fakeD1() }, ep = 'https://fcm.googleapis.com/fcm/send/abc', real = globalThis.fetch, woke = [];
  globalThis.fetch = async (u, o) => { if (String(u).startsWith(ep)) { woke.push(o.headers.Authorization); return new Response('', { status: 201 }); } return new Response(JSON.stringify({ daily: { time: [], precipitation_probability_max: [] } })); };
  try {
    const sub = (trip) => call(env, 'POST', '/api/push/sub', { body: { sub: { endpoint: ep }, trip } });
    assert.equal((await call(env, 'POST', '/api/push/sub', { body: { sub: { endpoint: 'https://evil.example/x' }, trip: {} } })).status, 400);
    await sub({ dest: 'רומא', abroad: true, date: '2026-11-15', nights: 3, la: 41.9, lo: 12.5, days: [['הקולוסיאום'], ['הוותיקן']] });
    assert.equal(await runReminders(env, Date.parse('2026-11-14T16:00:00Z')), 1);
    assert.equal(woke.length, 1); assert.match(woke[0], /^vapid t=/);
    const m = await (await call(env, 'POST', '/api/push/msg', { body: { endpoint: ep } })).json();
    assert.equal(m.title, 'מחר טסים לרומא'); assert.equal(m.url, '/#leave');
    assert.equal(await runReminders(env, Date.parse('2026-11-14T17:00:00Z')), 0, 'not twice');
    assert.equal(await runReminders(env, Date.parse('2026-11-15T18:00:00Z')), 1);
    assert.match((await (await call(env, 'POST', '/api/push/msg', { body: { endpoint: ep } })).json()).body, /הוותיקן/);
    globalThis.fetch = async () => new Response('', { status: 410 });
    await runReminders(env, Date.parse('2026-11-19T09:00:00Z'));
    assert.equal(env.DB.raw.prepare('SELECT COUNT(*) AS n FROM push_subs').get().n, 0, 'a gone subscription is removed');
    assert.equal((await (await call(env, 'GET', '/api/push/key')).json()).key.length > 80, true);
  } finally { globalThis.fetch = real; }
});

test('the destination list says which places are ready, and the hourly job builds missing ones', async () => {
  let asked = 0;
  const env = { DB: fakeD1(), AI: { run: async () => { asked++; return { response: JSON.stringify({ n: 'לונדון', en: 'London', at: [1, 2, 3].map((i) => ({ n: 'מקום ' + i, la: 51.5 + i / 100, lo: -0.1, who: i === 3 ? 'adults' : 'all', adv: i === 1 ? 1 : 0, in: 1 })) }) }; } } };
  let l = (await (await call(env, 'GET', '/api/destlist')).json()).list;
  assert.equal(l.find((x) => x.n === 'רומא').ready, true); assert.equal(l.find((x) => x.n === 'לונדון').ready, false);
  assert.equal(await prebuild(env, 1), 1); assert.equal(asked, 1);
  const d = JSON.parse(env.DB.raw.prepare("SELECT json FROM dests WHERE k='code:LON'").get().json);
  assert.equal(d.at[0].adv, 1); assert.equal(d.at[2].who, 'adults'); assert.equal(d.at[0].in, 1);
  env.DB.raw.exec('DELETE FROM cache');
  l = (await (await call(env, 'GET', '/api/destlist')).json()).list;
  assert.equal(l.find((x) => x.n === 'לונדון').ready, true);
});

test('a misspelled destination is resolved to real places only, with Israel told apart', async () => {
  const real = globalThis.fetch;
  const tp = { 'yerevan': [{ name: 'Yerevan', code: 'EVN', country_name: 'Armenia', coordinates: { lat: 40.18, lon: 44.51 } }], 'ירושלים': [{ name: 'ירושלים', code: 'JRS', country_name: 'ישראל', coordinates: { lat: 31.77, lon: 35.21 } }] };
  globalThis.fetch = async (u) => { u = String(u);
    if (u.includes('travelpayouts')) { const t = new URL(u).searchParams.get('term').toLowerCase(); return new Response(JSON.stringify(tp[t] || [])); }
    return new Response('[]'); };
  try {
    const env = { DB: fakeD1(), AI: { run: async () => ({ response: JSON.stringify({ cands: [{ he: 'ירוואן', en: 'Yerevan', country: 'Armenia' }, { he: 'עיר מומצאת', en: 'Nowhereville', country: 'Nowhere' }] }) }) } };
    const r = await (await call(env, 'GET', '/api/resolve?q=' + encodeURIComponent('ירבאן'))).json();
    assert.equal(r.guessed, true); assert.equal(r.cands.length, 1, 'the invented place is dropped');
    assert.deepEqual([r.cands[0].code, r.cands[0].il], ['EVN', 0]);
    const j = await (await call(env, 'GET', '/api/resolve?q=' + encodeURIComponent('ירושלים'))).json();
    assert.equal(j.cands[0].il, 1); assert.equal(j.cands[0].code, '');
    const none = await (await call({ DB: fakeD1(), AI: { run: async () => ({ response: '{"cands":[]}' }) } }, 'GET', '/api/resolve?q=qqqq')).json();
    assert.deepEqual(none.cands, []);
  } finally { globalThis.fetch = real; }
  assert.equal(mapNomCity([{ lat: '40.1', lon: '44.5', addresstype: 'city', name: 'Երևան', namedetails: { 'name:he': 'ירוואן', 'name:en': 'Yerevan' }, address: { country: 'ארמניה', country_code: 'am' } }])[0].n, 'ירוואן');
  const d = cleanDest({ n: 'ירוואן', at: [[40.18, 44.51], [40.2, 44.5], [40.1, 44.6], [29.55, 34.95]].map((c, i) => ({ n: 'מקום ' + i, la: c[0], lo: c[1] })) }, { ab: true, la: 40.18, lo: 44.51 });
  assert.equal(d.at.length, 3, 'a place 1,000 km away is dropped'); assert.equal(d.abroad, 1);
  const far = cleanDest({ n: 'אתיופיה', at: [[9.0, 38.7], [12.0, 39.0], [12.6, 37.5], [7.0, 38.5]].map((c, i) => ({ n: 'מקום ' + i, la: c[0], lo: c[1] })) }, { ab: true, la: 9.0, lo: 38.7 });
  assert.equal(far.at.length, 4, 'a wide region keeps places within 700 km when too few are close');
});

test('a country typed as a destination becomes a choice of its cities', async () => {
  const real = globalThis.fetch;
  globalThis.fetch = async (u) => { u = String(u);
    if (u.includes('travelpayouts')) { const sp = new URL(u).searchParams, t = sp.get('term').toLowerCase();
      if (t === 'ethiopia') return new Response(JSON.stringify([{ name: sp.get('locale') === 'he' ? 'אדיס אבבה' : 'Addis Ababa', code: 'ADD', country_name: 'אתיופיה', coordinates: { lat: 9.0, lon: 38.75 } }]));
      return new Response('[]'); }
    if (u.includes('nominatim')) return new Response(JSON.stringify([{ lat: '10.2', lon: '38.6', addresstype: 'country', type: 'administrative', class: 'boundary', name: 'ኢትዮጵያ', namedetails: { 'name:he': 'אתיופיה', 'name:en': 'Ethiopia' }, address: { country: 'אתיופיה', country_code: 'et' } }]));
    return new Response('[]'); };
  try {
    const r = await (await call({ DB: fakeD1() }, 'GET', '/api/resolve?q=' + encodeURIComponent('אתיופיה'))).json();
    assert.equal(r.cands.length, 1); assert.equal(r.cands[0].n, 'אדיס אבבה'); assert.equal(r.cands[0].code, 'ADD');
  } finally { globalThis.fetch = real; }
});

test('/admin serves the app page', async () => {
  const env = { DB: fakeD1(), ASSETS: { fetch: async (r) => new Response('app ' + new URL(r.url).pathname) } };
  assert.equal(await (await worker.fetch(new Request('https://go.hania360.com/admin'), env)).text(), 'app /');
});

test('multi-stop rain looks at the stop you sleep in that night', async () => {
  const { placeOn, cleanTrip } = await import('../src/push.js');
  const t = cleanTrip({ date: '2026-11-10', nights: 7, la: 52.37, lo: 4.9, pts: [[0, 52.37, 4.9], [3, 48.86, 2.35], [5, 50.85, 4.35]] });
  assert.deepEqual(placeOn(t, 1), { la: 52.37, lo: 4.9 });
  assert.deepEqual(placeOn(t, 3), { la: 48.86, lo: 2.35 });
  assert.deepEqual(placeOn(t, 6), { la: 50.85, lo: 4.35 });
  assert.deepEqual(placeOn(cleanTrip({ date: '2026-11-10', la: 1, lo: 2 }), 4), { la: 1, lo: 2 });
});

test('flights home: from the destination to Tel Aviv, one way, cached apart from the way there', async () => {
  const env = { DB: fakeD1(), TRAVELPAYOUTS_TOKEN: 't' }, seen = [], real = globalThis.fetch;
  globalThis.fetch = async (u) => { seen.push(new URL(String(u)).searchParams); return new Response(JSON.stringify({ success: true, data: [{ departure_at: '2026-12-24T16:05:00+01:00', price: 612, airline: 'AZ', flight_number: '808', transfers: 0, duration_to: 205, link: '/x' }] })); };
  try {
    const j = await (await call(env, 'GET', '/api/flights?back=1&dest=FCO&date=2026-12-24&ret=2026-12-30')).json();
    const q = seen[0];
    assert.equal(q.get('origin'), 'FCO'); assert.equal(q.get('destination'), 'TLV'); assert.equal(q.get('one_way'), 'true'); assert.equal(q.get('return_at'), null);
    assert.deepEqual([j.flights[0].dep, j.flights[0].date, j.flights[0].airline + j.flights[0].number], ['16:05', '2026-12-24', 'AZ808']);
    await call(env, 'GET', '/api/flights?dest=FCO&date=2026-12-24');
    assert.equal(seen.length, 2); assert.equal(seen[1].get('origin'), 'TLV');
  } finally { globalThis.fetch = real; }
});

test('a generated destination drops repeats, same-spot places and generic stand-ins, and refuses non-Hebrew names', () => {
  const mk = (extra) => ({ n: 'ים המלח', hotel: { n: 'h', la: 31.5, lo: 35.4 }, at: [
    { n: 'מצדה', en: 'Masada', la: 31.3156, lo: 35.3536 }, { n: 'שמורת עין גדי', en: 'Ein Gedi', la: 31.4604, lo: 35.3896 }, { n: 'קומראן', en: 'Qumran', la: 31.7415, lo: 35.459 }, ...extra ] });
  const d = cleanDest(mk([{ n: 'חנות בדואית', la: 31.6, lo: 35.5 }, { n: 'מצדה', la: 31.4, lo: 35.4 }, { n: 'נקודה זהה', la: 31.3156, lo: 35.3536 }, { n: 'עינות צוקים', en: 'Einot Tzukim', la: 31.7108, lo: 35.455 }]), { il: true });
  assert.deepEqual(d.at.map((x) => x.n), ['מצדה', 'שמורת עין גדי', 'קומראן', 'עינות צוקים']);
  assert.equal(d.v, 3);
  assert.equal(cleanDest({ ...mk([]), n: 'Ανκοκ' }, { il: true }), null);
  assert.equal(cleanDest({ ...mk([]), n: 'Bangkok' }, { il: true }), null);
});

test('funnelOf sums the weekly funnel steps', async () => {
  const { funnelOf } = await import('../src/worker.js');
  assert.deepEqual(funnelOf({ open: 10, start: 3, ready_trip: 1, demo_open: 2, day_ok: 4, view_make: 1 }, 2), { open: 10, started: 6, plan: 4, shared: 1, booking: 2 });
  assert.deepEqual(funnelOf({}, undefined), { open: 0, started: 0, plan: 0, shared: 0, booking: 0 });
});

test('AI budgets: people and the night job never share one, and a full day queues the request for the night', async () => {
  let asked = 0;
  const reply = { response: JSON.stringify({ n: 'קהיר', en: 'Cairo', at: [1, 2, 3].map((i) => ({ n: 'מקום ' + i, la: 30 + i / 100, lo: 31.2, who: 'all' })) }) };
  const env = { DB: fakeD1(), AI_DAILY_CAP: '2', AI_BG_CAP: '3', AI: { run: async () => { asked++; return reply; } } };
  const dev = '11111111-1111-1111-1111-111111111111';
  const day = new Date().toISOString().slice(0, 10);
  env.DB.raw.prepare('INSERT INTO counters (k,n) VALUES (?,?)').run('ai:' + day, 2);
  const r = await call(env, 'POST', '/api/dest', { body: { q: 'קהיר', code: 'CAI' }, device: dev });
  assert.equal(r.status, 503); assert.equal((await r.json()).error, 'busy'); assert.equal(asked, 0, 'no paid call past the cap');
  assert.ok(env.DB.raw.prepare("SELECT 1 FROM cache WHERE k='wantq:code:CAI'").get(), 'queued for the night');
  assert.equal(await prebuild(env, 1), 1, 'the night job has its own budget'); assert.equal(asked, 1);
  assert.equal(JSON.parse(env.DB.raw.prepare("SELECT json FROM dests WHERE k='code:CAI'").get().json).n, 'קהיר');
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS c FROM cache WHERE k LIKE 'wantq:%'").get().c, 0);
  const again = await call(env, 'POST', '/api/dest', { body: { q: 'קהיר', code: 'CAI' }, device: dev });
  assert.equal((await again.json()).dest.n, 'קהיר', 'ready the next time, at no cost');
  // the night job stops at its own cap
  env.DB.raw.prepare("UPDATE counters SET n=3 WHERE k=?").run('aibg:' + day);
  const before = asked; assert.equal(await prebuild(env, 4), 0); assert.equal(asked, before);
});

test('the night job runs only at night, skips after a busy day, and gives up on a place after three misses', async () => {
  let asked = 0;
  const env = { DB: fakeD1(), AI_DAILY_CAP: '100', AI_BG_CAP: '100', AI: { run: async () => { asked++; return { response: '{}' }; } } };
  assert.equal(await nightBuild(env, Date.parse('2026-12-10T10:00:00Z')), 0, 'noon in Israel'); assert.equal(asked, 0);
  env.DB.raw.prepare('INSERT INTO counters (k,n) VALUES (?,?)').run('ai:2026-12-09', 90);
  assert.equal(await nightBuild(env, Date.parse('2026-12-10T01:00:00Z')), 0, 'yesterday was busy'); assert.equal(asked, 0);
  env.DB.raw.prepare("UPDATE counters SET n=10 WHERE k='ai:2026-12-09'").run();
  for (let i = 0; i < 4; i++) await prebuild(env, 1);
  const first = env.DB.raw.prepare("SELECT n FROM counters WHERE k LIKE 'bfail:%' ORDER BY k LIMIT 1").get();
  assert.ok(first && first.n <= 3, 'counted misses');
  const keys = env.DB.raw.prepare("SELECT k,n FROM counters WHERE k LIKE 'bfail:%'").all();
  assert.ok(keys.every((x) => x.n <= 3), 'no place tried more than three times');
});

test('the editor phone is told once a day when people pass 80% of the budget', async () => {
  const real = globalThis.fetch; let woke = 0; globalThis.fetch = async () => { woke++; return new Response('', { status: 201 }); };
  try {
    const env = { DB: fakeD1(), AI_DAILY_CAP: '10' }, ep = 'https://fcm.googleapis.com/fcm/send/abc';
    env.DB.raw.prepare("INSERT INTO kv (k,v) VALUES ('admin_push',?)").run(ep);
    const now = Date.parse('2026-12-10T12:00:00Z');
    env.DB.raw.prepare('INSERT INTO counters (k,n) VALUES (?,?)').run('ai:2026-12-10', 5);
    assert.equal(await budgetAlert(env, now), false);
    env.DB.raw.prepare("UPDATE counters SET n=8 WHERE k='ai:2026-12-10'").run();
    assert.equal(await budgetAlert(env, now), true); assert.equal(await budgetAlert(env, now), false, 'once a day'); assert.equal(woke, 1);
    const m = await (await call(env, 'POST', '/api/push/msg', { body: { endpoint: ep } })).json();
    assert.match(m.title, /מכסת ה-AI/);
  } finally { globalThis.fetch = real; }
});

test('the editor phone signs up for the budget warning with the editor key only', async () => {
  const real = globalThis.fetch; let woke = 0; globalThis.fetch = async () => { woke++; return new Response('', { status: 201 }); };
  try {
    const env = { DB: fakeD1(), ADMIN_KEY: 'k'.repeat(20) }, ep = 'https://fcm.googleapis.com/fcm/send/xyz';
    assert.equal((await call(env, 'POST', '/api/push/admin', { body: { endpoint: ep } })).status, 403);
    assert.equal((await call(env, 'POST', '/api/push/admin', { body: { endpoint: ep, test: true }, admin: 'k'.repeat(20) })).status, 200);
    assert.equal(woke, 1);
    assert.match((await (await call(env, 'POST', '/api/push/msg', { body: { endpoint: ep } })).json()).title, /התראות העורך/);
  } finally { globalThis.fetch = real; }
});

test('public pages: Passover pages, pages for built destinations, and the shared-trip preview', async () => {
  const env = { DB: fakeD1() };
  const at = Array.from({ length: 7 }, (_, i) => ({ n: 'מקום ' + i, la: 50.08 + i / 1000, lo: 14.42, who: 'all', min: 0, a: 0, c: 0, rec: 'טיפ' }));
  env.DB.raw.prepare('INSERT INTO dests (k,json,ts) VALUES (?,?,?)').run('code:PRG', JSON.stringify({ n: 'פראג', en: 'Prague', code: 'PRG', abroad: 1, dur: 240, hotel: { n: 'h', la: 50.0755, lo: 14.4378, p: 800 }, at }), 1);
  env.DB.raw.prepare('INSERT INTO dests (k,json,ts) VALUES (?,?,?)').run('code:XXX', JSON.stringify({ n: 'רחוק', en: 'Faraway', abroad: 1, hotel: { la: 0, lo: 0 }, at }), 1);
  const pes = await call(env, 'GET', '/d/pesach-2027-abroad');
  assert.equal(pes.status, 200); assert.match(await pes.text(), /13 באפריל 2027/);
  const pr = await call(env, 'GET', '/d/prague'); assert.equal(pr.status, 200); assert.match(await pr.text(), /פראג עם ילדים/);
  assert.equal((await call(env, 'GET', '/d/faraway')).status, 404, 'places far from the hotel are not a page');
  assert.match(await (await call(env, 'GET', '/sitemap.xml')).text(), /\/d\/prague/);
  env.DB.raw.prepare('INSERT INTO trips (device,state,ts) VALUES (?,?,?)').run('s:abcdefghjk', JSON.stringify({ dest: { n: 'רומא', at: [{ n: 'הקולוסיאום' }] }, date: '2027-04-14', nights: 4, ages: [40, 38, 8] }), 1);
  const real = globalThis.fetch; globalThis.fetch = async () => new Response('{}', { status: 404 });
  try {
    const t = await (await call(env, 'GET', '/t/abcdefghjk')).text();
    assert.match(t, /og:title" content="טיול לרומא · 14.4–18.4"/); assert.match(t, /עם ילד אחד: הקולוסיאום/); assert.match(t, /#view=abcdefghjk/);
  } finally { globalThis.fetch = real; }
});
