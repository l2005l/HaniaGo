import test from 'node:test';
import assert from 'node:assert/strict';
import { photosApi, imgApi, airportPhoto, pick, creditOf, sharesWord, plain } from '../src/photos.js';

const page = (title, lat, lon, file) => ({ title, coordinates: [{ lat, lon }], pageimage: file, thumbnail: file ? { source: 'https://thumb.wikimedia.org/x/' + file + '?utm_source=x', width: 960, height: 640 } : undefined });
const info = (title, lic, artist) => ({ title, imageinfo: [{ descriptionurl: 'https://commons.wikimedia.org/wiki/' + title, extmetadata: { LicenseShortName: { value: lic }, Artist: { value: artist } } }] });

test('the article for a place: a Hebrew one that shares a word with its name, else the nearest with a photo', () => {
  const he = [page('פורום רומanum', 41.8925, 12.4853, 'F.jpg'), page('הקולוסיאום', 41.8903, 12.4922, 'Colosseo.jpg'), page('רשימת אתרים ברומא', 41.89, 12.49, 'L.jpg')];
  assert.equal(pick(he, 41.8902, 12.4922, 'הקולוסיאום', 700).title, 'הקולוסיאום');
  assert.equal(pick(he, 41.8902, 12.4922, 'גן החיות', 700), null);
  const en = [page('Arch of Constantine', 41.8897, 12.4908, 'Arch.jpg'), page('Colosseum', 41.8903, 12.4922, 'Colosseo.jpg'), page('Nowhere', 41.8903, 12.4922)];
  assert.equal(pick(en, 41.8902, 12.4922, null, 250).title, 'Colosseum');
  assert.equal(pick(en, 41.95, 12.6, null, 250), null);
});

test('credit: only free licences, photographer as plain text', () => {
  assert.deepEqual(creditOf(info('File:A.jpg', 'CC BY-SA 4.0', '<a href="//commons.wikimedia.org/wiki/User:X">Jane &amp; Co</a>').imageinfo[0]), { license: 'CC BY-SA 4.0', by: 'Jane & Co', file: 'https://commons.wikimedia.org/wiki/File:A.jpg' });
  assert.equal(creditOf(info('File:B.jpg', 'Public domain', '').imageinfo[0]).license, 'Public domain');
  assert.equal(creditOf(info('File:C.jpg', 'Fair use', 'X').imageinfo[0]), null);
  assert.equal(creditOf({}), null);
  assert.ok(sharesWord('מזרקת טרווי', 'מזרקת טרווי והפנתיאון'));
  assert.equal(plain('<b>a</b>   b'), 'a b');
  assert.equal(plain('AlexTref871 , Jebulon , Diliff , Keith Yahl, Thomas Wolf , www.foto-tw.de , Jebulon again and more', 60), 'AlexTref871, Jebulon, Diliff, Keith Yahl, Thomas Wolf ועוד');
});

test('/api/photos: one photo per place with its credit, the city photo, and bad input refused', async () => {
  const calls = [];
  globalThis.fetch = async (u) => {
    u = new URL(String(u)); calls.push(u.hostname + ' ' + (u.searchParams.get('generator') || u.searchParams.get('prop')));
    const host = u.hostname, sp = u.searchParams;
    let body = { query: { pages: [] } };
    if (sp.get('generator') === 'geosearch' && host.startsWith('he.')) body = { query: { pages: sp.get('ggscoord').startsWith('41.8902') ? [page('הקולוסיאום', 41.8903, 12.4922, 'Colosseo_2020.jpg')] : [] } };
    else if (sp.get('generator') === 'geosearch') body = { query: { pages: [page('Bioparco di Roma', 41.9172, 12.4855, 'Bioparco.jpg'), page('Far', 41.95, 12.5, 'Far.jpg')] } };
    else if (sp.get('prop') === 'imageinfo') { const t = sp.get('titles'); body = { query: { normalized: [{ from: t, to: t.replace(/_/g, ' ') }], pages: [info(t.replace(/_/g, ' '), t.includes('Bioparco') ? 'Fair use' : 'CC BY-SA 4.0', 'Someone')] } }; }
    else if (sp.get('titles') === 'רומא') body = { query: { pages: [{ title: 'רומא', pageimage: 'Rome_Montage.png', thumbnail: { source: 'https://upload.wikimedia.org/r.png?utm_source=he', width: 1000, height: 1400 } }] } };
    return new Response(JSON.stringify(body), { status: 200 });
  };
  const r = await photosApi(new Request('https://go.test/api/photos?p=41.8902,12.4922,' + encodeURIComponent('הקולוסיאום') + '|41.917,12.4853,' + encodeURIComponent('ביופארקו, גן החיות') + '|999,1,x&city=' + encodeURIComponent('רומא')));
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.photos.length, 2);
  assert.equal(j.photos[0].title, 'הקולוסיאום');
  assert.equal(j.photos[0].license, 'CC BY-SA 4.0');
  assert.equal(j.photos[0].src, 'https://thumb.wikimedia.org/x/Colosseo_2020.jpg');
  assert.match(j.photos[0].page, /^https:\/\/he\.wikipedia\.org\/wiki\//);
  assert.equal(j.photos[1], null, 'a photo without a free licence is not shown');
  assert.equal(j.city.license, 'CC BY-SA 4.0');
  assert.equal((await photosApi(new Request('https://go.test/api/photos'))).status, 400);
});

test('an airport photo comes from Wikidata by its IATA code, a city code goes to its main airport', async () => {
  const seen = [];
  globalThis.fetch = async (u) => {
    u = new URL(String(u)); const sp = u.searchParams; seen.push(sp.get('srsearch') || sp.get('action') || sp.get('prop'));
    let body = {};
    if (sp.get('list') === 'search') body = { query: { search: sp.get('srsearch').endsWith('=FCO') ? [{ title: 'Q1' }] : [] } };
    else if (sp.get('action') === 'wbgetentities') body = { entities: { Q1: { labels: { he: { value: 'נמל התעופה פיומיצ׳ינו' } }, claims: { P18: [{ mainsnak: { datavalue: { value: 'Fiumicino T3.jpg' } } }] } } } };
    else if (sp.get('prop') === 'imageinfo') body = { query: { pages: [{ title: 'File:Fiumicino T3.jpg', imageinfo: [{ thumburl: 'https://upload.wikimedia.org/t/F.jpg', thumbwidth: 1280, thumbheight: 853, descriptionurl: 'https://commons.wikimedia.org/wiki/File:F.jpg', extmetadata: { LicenseShortName: { value: 'CC BY 2.0' }, Artist: { value: 'Ann' } } }] }] } };
    return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const a = await airportPhoto('ROM');
  assert.equal(a.iata, 'FCO'); assert.equal(a.title, 'נמל התעופה פיומיצ׳ינו'); assert.equal(a.license, 'CC BY 2.0');
  assert.ok(seen.includes('haswbstatement:P238=FCO'));
  assert.equal(await airportPhoto('XXX'), null);
  const r = await photosApi(new Request('https://go.test/api/photos?air=ROM,xx1'));
  assert.equal((await r.json()).air.ROM.by, 'Ann');
});

test('the image relay only passes Wikimedia images', async () => {
  globalThis.fetch = async () => new Response('img', { status: 200, headers: { 'content-type': 'image/jpeg' } });
  const ok = await imgApi(new Request('https://go.test/api/img?u=' + encodeURIComponent('https://upload.wikimedia.org/a.jpg')));
  assert.equal(ok.status, 200); assert.equal(ok.headers.get('access-control-allow-origin'), '*');
  assert.equal((await imgApi(new Request('https://go.test/api/img?u=' + encodeURIComponent('https://evil.example/a.jpg')))).status, 400);
  assert.equal((await imgApi(new Request('https://go.test/api/img?u=http://upload.wikimedia.org/a.jpg'))).status, 400);
});
