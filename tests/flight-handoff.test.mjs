import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import assert from 'node:assert/strict';
import { test } from 'node:test';

const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const names = ['pax', 'OW', 'aviaUrl', 'tripStart', 'tripNights', 'wlOn', 'oneWay'];
const lines = html.split('\n');
const linkCode = names.map(name => {
  const line = lines.find(line => line.startsWith('function ' + name + '('));
  assert.ok(line, 'Missing flight link helper ' + name);
  return line;
}).join('\n');
const renderer = html.match(/function vFlight\(\)\{[\s\S]*?(?=\/\* ---- the way home:)/)?.[0];
assert.ok(renderer, 'Missing flight results renderer');

function render({ ow, near = false, date = '2027-01-07', trip = 'rt' }) {
  return runInNewContext(linkCode + '\n' + renderer + '\n({ html: vFlight(), returnUrl: wlOn({ date: "2027-01-11" }, 1) })', {
    S: { date: '2027-01-07', trip, fam: [{ a: 31 }, { a: 33 }] },
    FL: { ow, near, st: 'ok', list: [{}] },
    WL: 'https://flights.hania360.com/',
    D: () => ({ code: 'FCO', n: 'Rome', abroad: true }),
    multi: () => false,
    nights: () => 4,
    addDays: (day, n) => new Date(Date.parse(day) + n * 86400000).toISOString().slice(0, 10),
    flSorted: () => [{ date, airline: 'XX', number: '12', dep: '10:00', price: 123, link: 'available' }],
    esc: String, fmtD: String, nis: String,
    loadFlights() {},
    seg: () => '', clock: () => '', alertCard: () => '', bookedRow: () => '', flStatus: () => '', retCard: () => '',
  });
}

const link = id => 'https://flights.hania360.com/?flightSearch=' + id;
const expectLink = (html, id, label) => assert.ok(html.includes('href="' + link(id) + '">' + label + '</a>'), label + ' should link to ' + id);

test('outbound-only fallback links one way without changing the round-trip search', () => {
  const result = render({ ow: true });
  expectLink(result.html, 'TLV0701FCO2', 'להזמנה');
  expectLink(result.html, 'TLV0701FCO11012', 'חפש טיסות');
  assert.equal(result.returnUrl, link('FCO1101TLV2'));
});

test('nearby outbound-only rows use their own date; true return fares stay round trip', () => {
  expectLink(render({ ow: true, near: true, date: '2027-01-08' }).html, 'TLV0801FCO2', 'להזמנה');
  expectLink(render({ ow: false }).html, 'TLV0701FCO11012', 'להזמנה');
  expectLink(render({ ow: true, trip: 'ow' }).html, 'TLV0701FCO2', 'חפש טיסות');
});
