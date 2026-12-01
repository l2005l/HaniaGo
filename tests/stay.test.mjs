import test from 'node:test';
import assert from 'node:assert/strict';
import { politely, wantMode, firstFull, bestSpot, rankHotels, km, walkMin, groupCost, parseStars, photonPts, overpassHotels, postStay } from '../src/stay.js';

const VIE = { la: 48.2085, lo: 16.3721 };
const trip = [['סטפנסדום', 48.2084, 16.3731], ['שנברון', 48.1845, 16.3122], ['פרטר', 48.2166, 16.3958], ['בלוודר', 48.1915, 16.3809], ['הופבורג', 48.2065, 16.3655], ['רובע המוזיאונים', 48.2034, 16.3584], ['נאשמרקט', 48.1984, 16.3626]].map(([n, la, lo]) => ({ n, la, lo }));
const xmas = [['רתהאוזפלאץ', 48.2108, 16.3575], ['שפיטלברג', 48.2035, 16.3535], ['אם הוף', 48.2105, 16.3678], ['מריה תרזיה', 48.2045, 16.3605], ['קרלספלאץ', 48.2005, 16.37], ['שנברון', 48.1848, 16.3122], ['בלוודר', 48.1915, 16.3809]].map(([n, la, lo]) => ({ n, la, lo }));
const zara = [{ n: 'Zara', la: 48.20827, lo: 16.37137 }, { n: 'Zara', la: 48.19991, lo: 16.35367 }, { n: 'Zara', la: 48.24267, lo: 16.43716 }];

test('walking minutes: a kilometre is about a quarter of an hour', () => {
  assert.equal(Math.round(walkMin(1)), 16);
  assert.ok(Math.abs(km(VIE, { la: 48.2175, lo: 16.3721 }) - 1) < 0.01);
});

test('one place is enough for a chain, several for markets', () => {
  const p = { la: 48.2083, lo: 16.3714 };
  assert.ok(groupCost(p, { mode: 'any', pts: zara }) < 1);
  assert.ok(groupCost(p, { mode: 'many', pts: xmas }) > groupCost(p, { mode: 'any', pts: xmas }));
  assert.ok(groupCost(p, { mode: 'trip', pts: [{ n: 'far', la: 49.2, lo: 16.3 }] }) === 35);
});

test('Vienna: the best spot sits between the markets, Zara and the sights, in the old city', () => {
  const g = [{ key: 'trip', mode: 'trip', w: 1, pts: trip }, { key: 'w0', mode: 'many', w: 1.5, pts: xmas }, { key: 'w1', mode: 'any', w: 1.5, pts: zara }];
  const b = bestSpot(g, VIE);
  assert.ok(b.la > 48.200 && b.la < 48.212 && b.lo > 16.355 && b.lo < 16.374, JSON.stringify(b));
  assert.ok(b.r >= 250 && b.r <= 1000);
  // only Zara: right next to a branch
  const z = bestSpot([{ key: 'w1', mode: 'any', w: 1, pts: zara }], VIE);
  assert.ok(Math.min(...zara.map((x) => km(x, z))) < 0.15);
  // nothing found: the city centre
  assert.deepEqual(bestSpot([{ key: 'w', mode: 'any', pts: [] }], VIE).la, VIE.la);
});

test('hotels: ranked by walking, filtered by stars when known, duplicates merged', () => {
  const g = [{ key: 'w1', mode: 'any', w: 1, pts: zara }];
  const list = [
    { n: 'Far Hotel', la: 48.23, lo: 16.40, stars: 5 },
    { n: 'Hotel Kaiserin Elisabeth', la: 48.20712, lo: 16.37233, stars: null },
    { n: 'Kaiserin Elisabeth', la: 48.20714, lo: 16.37230, stars: 4 },
    { n: 'Cheap Inn', la: 48.2084, lo: 16.3715, stars: 2 },
  ];
  const r = rankHotels(list, g, 4);
  assert.deepEqual(r.map((h) => h.n), ['Hotel Kaiserin Elisabeth', 'Far Hotel']);
  assert.equal(r[0].stars, 4);
  assert.equal(r[0].near[0].n, 'Zara');
  assert.ok(rankHotels(list, g, 0).some((h) => h.n === 'Cheap Inn'));
});

test('parsing map answers', () => {
  assert.equal(parseStars('4S'), 4); assert.equal(parseStars('3.5'), 3.5); assert.equal(parseStars('yes'), null); assert.equal(parseStars('9'), null);
  assert.deepEqual(photonPts({ features: [{ geometry: { coordinates: [16.37, 48.2] }, properties: { name: 'Zara', osm_key: 'shop', osm_value: 'clothes' } }, { geometry: { coordinates: [1, 2] }, properties: {} }] }), [{ n: 'Zara', la: 48.2, lo: 16.37, key: 'shop', val: 'clothes' }]);
  assert.deepEqual(overpassHotels({ elements: [{ lat: 48.2, lon: 16.3, tags: { name: 'A', stars: '4' } }, { center: { lat: 48.1, lon: 16.2 }, tags: { name: 'B' } }, { lat: 1, lon: 1, tags: {} }] }), [{ n: 'A', la: 48.2, lo: 16.3, stars: 4 }, { n: 'B', la: 48.1, lo: 16.2, stars: null }]);
});

test('the endpoint: wishes become map points, the AI never gives coordinates', async () => {
  const cache = new Map(), asked = [];
  const h = {
    askJson: async (env, sys, input) => { asked.push(input); const l = JSON.parse(input); return { wants: l.map((t) => (t === 'זארה' ? { label: 'זארה', icon: '🛍️', mode: 'many', search: ['Zara'], places: [] } : { none: true })) }; },
    cacheGet: async (env, k) => cache.get(k) || null, cachePut: async (env, k, v) => { cache.set(k, v); }, bump: async () => 1,
    json: (b, s = 200) => new Response(JSON.stringify(b), { status: s }), bad: (m) => new Response(JSON.stringify({ error: m }), { status: 400 }),
  };
  const real = globalThis.fetch; let calls = 0;
  globalThis.fetch = async (u) => { calls++; u = String(u);
    if (u.includes('photon') && u.includes('q=Zara')) return new Response(JSON.stringify({ features: zara.concat([{ n: 'Zara Home', la: 48.2037, lo: 16.3705 }, { n: 'Other', la: 48.2, lo: 16.36 }]).map((z) => ({ geometry: { coordinates: [z.lo, z.la] }, properties: { name: z.n } })) }));
    if (u.includes('photon')) return new Response(JSON.stringify({ features: [{ geometry: { coordinates: [16.3723, 48.2081] }, properties: { name: 'Hotel Near' } }] }));
    if (u.includes('overpass')) return new Response('busy', { status: 504 });
    return new Response('{}', { status: 404 }); };
  try {
    const req = (b) => new Request('https://go.test/api/stay', { method: 'POST', body: JSON.stringify(b) });
    const j = await (await postStay(req({ city: 'Vienna', la: VIE.la, lo: VIE.lo, stars: 4, trip, want: ['זארה', 'משהו שלא קיים', 'זארה'] }), {}, h)).json();
    assert.deepEqual(asked, ['["זארה","משהו שלא קיים"]']); // one AI call for all the wishes
    assert.equal(j.groups[1].mode, 'many');
    assert.equal(j.groups.length, 3);
    assert.equal(j.groups[1].pts.length, 4); // the three branches and Zara Home, not "Other"
    assert.equal(j.groups[2].none, true);
    assert.equal(j.hotels[0].n, 'Hotel Near');
    assert.ok(j.here.find((x) => x.k === 'w0').min < 15);
    const n = calls;
    await postStay(req({ city: 'Vienna', la: VIE.la, lo: VIE.lo, trip, want: ['זארה'] }), {}, h);
    assert.ok(calls - n <= 2, 'the wish is cached');
    assert.equal((await postStay(req({ city: '', la: 1, lo: 1 }), {}, h)).status, 400);
  } finally { globalThis.fetch = real; }
});

test('mode: a mall is one place, markets are several', async () => {
  assert.equal(wantMode('קניון או מרכז קניות', 'many'), 'any');
  assert.equal(wantMode('שווקי חג המולד', 'any'), 'many');
  assert.equal(wantMode('Zara', 'many'), 'many');
  assert.equal(wantMode('Zara', 'any'), 'any');
  assert.deepEqual(await firstFull([Promise.resolve([]), new Promise((r) => setTimeout(() => r([1]), 10))]), [1]);
  assert.deepEqual(await firstFull([Promise.resolve([]), Promise.reject(new Error('x'))]), []);
});

test('photon: never more than 3 at once, one retry after a refusal', async () => {
  const real = globalThis.fetch; let now = 0, peak = 0, tries = 0;
  globalThis.fetch = async (u) => { now++; peak = Math.max(peak, now); await new Promise((r) => setTimeout(r, 15)); now--;
    if (String(u).includes('busy') && tries++ === 0) return new Response('', { status: 429 }); return new Response('{"ok":1}'); };
  try {
    const all = await Promise.all(Array.from({ length: 10 }, (_, i) => politely('https://x/' + i)));
    assert.equal(peak, 3); assert.equal(all.filter((x) => x && x.ok).length, 10);
    assert.deepEqual(await politely('https://x/busy'), { ok: 1 }); assert.equal(tries, 2);
  } finally { globalThis.fetch = real; }
});
