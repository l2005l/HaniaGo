// HaniaGo: the trip in motion.
// A full-screen globe (MapLibre with OpenFreeMap tiles, both free): the flight from Ben Gurion to the destination
// as a moving plane with day and night on the globe, what the window shows, and the sunset or sunrise on the way;
// then the landing, and each day of the route drawn stop by stop with a photo of every place (free licence, with
// its photographer and licence). Loaded only when opened; the page passes the trip in HaniaJourney.open(data).
(function () {
  'use strict';
  var STYLE = 'https://tiles.openfreemap.org/styles/liberty';
  var LIB = '/vendor/maplibre/maplibre-gl.mjs', CSS = '/vendor/maplibre/maplibre-gl.css', RTL = '/vendor/maplibre/mapbox-gl-rtl-text.js';
  var TLV = { la: 32.0114, lo: 34.8867, code: 'TLV', n: 'נתב״ג' };
  var FLY_MS = 22000, SEG_MS = 1900, STAY_MS = 2600;
  var RAD = Math.PI / 180, DEG = 180 / Math.PI;
  var TZ = { ROM: 'Europe/Rome', FCO: 'Europe/Rome', ATH: 'Europe/Athens', BUD: 'Europe/Budapest', LON: 'Europe/London', PAR: 'Europe/Paris', BCN: 'Europe/Madrid', PRG: 'Europe/Prague', LCA: 'Asia/Nicosia', AMS: 'Europe/Amsterdam', BER: 'Europe/Berlin', VIE: 'Europe/Vienna', MAD: 'Europe/Madrid', MIL: 'Europe/Rome', LIS: 'Europe/Lisbon', DXB: 'Asia/Dubai', BUS: 'Asia/Tbilisi', RHO: 'Europe/Athens', HER: 'Europe/Athens', PFO: 'Asia/Nicosia', SKG: 'Europe/Athens', KRK: 'Europe/Warsaw', WAW: 'Europe/Warsaw', BUH: 'Europe/Bucharest', SOF: 'Europe/Sofia', VAR: 'Europe/Sofia', TBS: 'Asia/Tbilisi', AUH: 'Asia/Dubai', BKK: 'Asia/Bangkok', NYC: 'America/New_York', ZRH: 'Europe/Zurich', MUC: 'Europe/Berlin', VCE: 'Europe/Rome', FLR: 'Europe/Rome', NAP: 'Europe/Rome', NCE: 'Europe/Paris', PMI: 'Europe/Madrid', IST: 'Europe/Istanbul', AYT: 'Europe/Istanbul', CFU: 'Europe/Athens', ZTH: 'Europe/Athens', JTR: 'Europe/Athens', JMK: 'Europe/Athens', BOJ: 'Europe/Sofia', RIG: 'Europe/Riga', VNO: 'Europe/Vilnius', TLL: 'Europe/Tallinn', BEG: 'Europe/Belgrade', ZAG: 'Europe/Zagreb', SPU: 'Europe/Zagreb', DBV: 'Europe/Zagreb', LJU: 'Europe/Ljubljana', SZG: 'Europe/Vienna', INN: 'Europe/Vienna', GVA: 'Europe/Zurich', FRA: 'Europe/Berlin', HAM: 'Europe/Berlin', CGN: 'Europe/Berlin', BRU: 'Europe/Brussels', DUB: 'Europe/Dublin', EDI: 'Europe/London', CPH: 'Europe/Copenhagen', STO: 'Europe/Stockholm', OSL: 'Europe/Oslo', HEL: 'Europe/Helsinki', REK: 'Atlantic/Reykjavik', MLA: 'Europe/Malta', TCI: 'Atlantic/Canary', AGP: 'Europe/Madrid', SVQ: 'Europe/Madrid', VLC: 'Europe/Madrid', OPO: 'Europe/Lisbon', LYS: 'Europe/Paris', MRS: 'Europe/Paris', CTA: 'Europe/Rome', BLQ: 'Europe/Rome', TIA: 'Europe/Tirane', EVN: 'Asia/Yerevan', BAK: 'Asia/Baku', RAK: 'Africa/Casablanca', HKT: 'Asia/Bangkok', DPS: 'Asia/Makassar', SIN: 'Asia/Singapore', TYO: 'Asia/Tokyo', SEL: 'Asia/Seoul', HKG: 'Asia/Hong_Kong', MIA: 'America/New_York', MCO: 'America/New_York', LAX: 'America/Los_Angeles', SEZ: 'Indian/Mahe', MRU: 'Indian/Mauritius', ZNZ: 'Africa/Dar_es_Salaam' };
  var REDUCE = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- the globe: great circles, the sun, day and night ---------- */
  function vec(p) { var a = p.la * RAD, b = p.lo * RAD; return [Math.cos(a) * Math.cos(b), Math.cos(a) * Math.sin(b), Math.sin(a)]; }
  function unvec(v) { return { la: Math.atan2(v[2], Math.sqrt(v[0] * v[0] + v[1] * v[1])) * DEG, lo: Math.atan2(v[1], v[0]) * DEG }; }
  function angle(a, b) { var u = vec(a), v = vec(b); return Math.acos(Math.max(-1, Math.min(1, u[0] * v[0] + u[1] * v[1] + u[2] * v[2]))); }
  function along(a, b, f) {
    var w = angle(a, b); if (w < 1e-9) return { la: a.la, lo: a.lo };
    var u = vec(a), v = vec(b), s = Math.sin(w), k1 = Math.sin((1 - f) * w) / s, k2 = Math.sin(f * w) / s;
    return unvec([k1 * u[0] + k2 * v[0], k1 * u[1] + k2 * v[1], k1 * u[2] + k2 * v[2]]);
  }
  function km(a, b) { return angle(a, b) * 6371; }
  function bearing(a, b) {
    var p1 = a.la * RAD, p2 = b.la * RAD, dl = (b.lo - a.lo) * RAD;
    return (Math.atan2(Math.sin(dl) * Math.cos(p2), Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl)) * DEG + 360) % 360;
  }
  // the longitude jumps by 360 across the date line: keep a line continuous so it is drawn the short way
  function lineOf(pts) { var out = [], prev = null; pts.forEach(function (p) { var lo = p.lo; if (prev != null) { while (lo - prev > 180) lo -= 360; while (lo - prev < -180) lo += 360; } out.push([lo, p.la]); prev = lo; }); return out; }
  // the point straight under the sun
  function subsolar(date) {
    var d = date.getTime() / 864e5 - 10957.5, g = (357.529 + 0.98560028 * d) * RAD, q = 280.459 + 0.98564736 * d;
    var L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD, e = (23.439 - 3.6e-7 * d) * RAD;
    var ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)), dec = Math.asin(Math.sin(e) * Math.sin(L));
    var gmst = ((18.697374558 + 24.06570982441908 * d) % 24 + 24) % 24, lo = ((ra * DEG - gmst * 15) % 360 + 540) % 360 - 180;
    return { la: dec * DEG, lo: lo };
  }
  function sunAlt(p, date) { return 90 - angle(p, subsolar(date)) * DEG; }
  function nightPoly(date) {
    var s = subsolar(date), dec = s.la * RAD; if (Math.abs(dec) < 0.002) dec = dec < 0 ? -0.002 : 0.002;
    var pole = dec > 0 ? -89.9 : 89.9, ring = [[-180, pole]];
    for (var lo = -180; lo <= 180; lo += 3) ring.push([lo, Math.atan(-Math.cos((lo - s.lo) * RAD) / Math.tan(dec)) * DEG]);
    ring.push([180, pole], [-180, pole]);
    return { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } };
  }

  /* ---------- the real way: around the closed airspace, through the hub ---------- */
  // Flights from Israel do not cross Lebanon, Syria, Iraq or Iran: they leave west over the sea and go north
  // through Cyprus and Turkey (Jordan and Saudi Arabia are open to the east). The way is the shortest one through
  // a few real waypoints that stays out of those countries (rough outlines, enough for a map of the flight).
  var CLOSED = [
    [[35.1, 33.05], [35.6, 33.25], [35.85, 33.4], [36.6, 32.3], [38.8, 33.4], [41.0, 34.4], [41.3, 36.5], [42.4, 37.1], [40.8, 37.1], [38.2, 36.9], [36.6, 36.8], [36.15, 36.0], [35.75, 35.85], [35.9, 34.9], [35.45, 34.1], [35.1, 33.05]],
    [[38.8, 33.4], [40.4, 31.9], [42.1, 31.1], [44.7, 29.2], [46.5, 29.1], [48.0, 29.9], [48.5, 30.5], [47.7, 31.0], [47.8, 32.0], [46.1, 33.0], [45.4, 34.0], [46.0, 35.1], [45.0, 36.3], [44.8, 37.2], [42.4, 37.1], [41.3, 36.5], [41.0, 34.4], [38.8, 33.4]],
    [[44.0, 39.4], [48.0, 38.8], [48.9, 38.4], [49.0, 37.6], [51.0, 36.8], [54.0, 37.3], [56.0, 37.9], [60.5, 36.6], [61.2, 35.6], [60.6, 33.6], [60.9, 31.5], [61.7, 31.4], [61.8, 30.8], [60.9, 29.8], [61.4, 29.3], [62.7, 28.3], [63.3, 26.7], [61.6, 25.2], [57.3, 25.6], [56.4, 27.1], [54.7, 26.5], [53.4, 26.9], [51.5, 27.9], [50.1, 30.1], [48.6, 29.9], [48.0, 29.9], [48.5, 30.5], [47.7, 31.0], [47.8, 32.0], [46.1, 33.0], [45.4, 34.0], [46.0, 35.1], [45.0, 36.3], [44.8, 37.2], [44.2, 37.9], [44.0, 39.4]]
  ];
  var WAY = [[32.4, 33.9], [33.9, 33.6], [35.2, 34.75], [36.1, 32.8], [37.0, 35.3], [38.7, 35.5], [39.9, 32.9], [38.4, 38.3], [39.9, 41.3], [41.0, 39.7], [41.6, 41.6], [41.7, 44.8], [42.5, 36.0],
    [29.5, 35.0], [28.0, 37.5], [26.5, 44.0], [24.5, 51.5], [23.6, 58.4], [21.0, 60.5], [27.5, 34.3], [30.5, 32.3]].map(function (w) { return { la: w[0], lo: w[1] }; });
  // the main hub of an airline, for a flight with one stop
  var HUB = { J2: [40.467, 50.047, 'GYD', 'באקו'], TK: [41.262, 28.742, 'IST', 'איסטנבול'], PC: [40.898, 29.309, 'SAW', 'איסטנבול'], A3: [37.936, 23.947, 'ATH', 'אתונה'], LH: [50.033, 8.570, 'FRA', 'פרנקפורט'], OS: [48.110, 16.570, 'VIE', 'וינה'], LO: [52.166, 20.967, 'WAW', 'ורשה'], LX: [47.458, 8.555, 'ZRH', 'ציריך'], AF: [49.010, 2.548, 'CDG', 'פריז'], KL: [52.310, 4.768, 'AMS', 'אמסטרדם'], BA: [51.470, -0.454, 'LHR', 'לונדון'], AZ: [41.800, 12.239, 'FCO', 'רומא'], SN: [50.901, 4.484, 'BRU', 'בריסל'], FZ: [25.253, 55.364, 'DXB', 'דובאי'], EK: [25.253, 55.364, 'DXB', 'דובאי'], EY: [24.433, 54.651, 'AUH', 'אבו דאבי'], ET: [8.978, 38.799, 'ADD', 'אדיס אבבה'], A9: [41.669, 44.955, 'TBS', 'טביליסי'], KM: [35.857, 14.477, 'MLA', 'מלטה'], RO: [44.571, 26.085, 'OTP', 'בוקרשט'], FB: [42.696, 23.411, 'SOF', 'סופיה'], OU: [45.743, 16.069, 'ZAG', 'זאגרב'], JU: [44.818, 20.309, 'BEG', 'בלגרד'], CY: [34.875, 33.625, 'LCA', 'לרנקה'], UX: [40.472, -3.561, 'MAD', 'מדריד'], IB: [40.472, -3.561, 'MAD', 'מדריד'], TP: [38.774, -9.134, 'LIS', 'ליסבון'], SK: [55.618, 12.656, 'CPH', 'קופנהגן'], AY: [60.317, 24.963, 'HEL', 'הלסינקי'], BT: [56.924, 23.971, 'RIX', 'ריגה'], H2: [44.571, 26.085, 'OTP', 'בוקרשט'],
    OA: [37.936, 23.947, 'ATH', 'אתונה'], OK: [50.101, 14.260, 'PRG', 'פראג'], VS: [51.470, -0.454, 'LHR', 'לונדון'], VY: [41.297, 2.078, 'BCN', 'ברצלונה'], DE: [50.033, 8.570, 'FRA', 'פרנקפורט'], EN: [48.354, 11.786, 'MUC', 'מינכן'],
    EW: [51.289, 6.767, 'DUS', 'דיסלדורף'], XQ: [36.899, 30.800, 'AYT', 'אנטליה'], VF: [40.898, 29.309, 'SAW', 'איסטנבול'], MS: [30.122, 31.406, 'CAI', 'קהיר'], RJ: [31.723, 35.993, 'AMM', 'עמאן'], GF: [26.271, 50.634, 'BAH', 'בחריין'],
    WY: [23.593, 58.284, 'MCT', 'מוסקט'], QR: [25.273, 51.608, 'DOH', 'דוחה'], HY: [41.258, 69.281, 'TAS', 'טשקנט'], KC: [43.352, 77.040, 'ALA', 'אלמטי'], AI: [28.556, 77.100, 'DEL', 'דלהי'], CA: [40.080, 116.584, 'PEK', 'בייג׳ינג'],
    HU: [40.080, 116.584, 'PEK', 'בייג׳ינג'], UA: [40.690, -74.174, 'EWR', 'ניו יורק'], DL: [40.641, -73.778, 'JFK', 'ניו יורק'], AA: [40.641, -73.778, 'JFK', 'ניו יורק'], AC: [43.677, -79.624, 'YYZ', 'טורונטו'],
    LY: [32.011, 34.887, 'TLV', 'תל אביב'], SU: [55.973, 37.415, 'SVO', 'מוסקבה'], PS: [50.345, 30.895, 'KBP', 'קייב'], B2: [53.882, 28.031, 'MSQ', 'מינסק'], WZ: [52.166, 20.967, 'WAW', 'ורשה'] };
  function inPoly(p, poly) { var x = p.lo, y = p.la, inside = false; for (var i = 0, j = poly.length - 1; i < poly.length; j = i++) { var xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside; } return inside; }
  function open_(a, b) { var n = Math.max(4, Math.ceil(km(a, b) / 15)); for (var i = 1; i < n; i++) { var p = along(a, b, i / n); for (var k = 0; k < CLOSED.length; k++) if (inPoly(p, CLOSED[k])) return false; } return true; }
  function closedAt(p) { return CLOSED.some(function (c) { return inPoly(p, c); }); }
  // shortest way from a to b through the waypoints (Dijkstra), staying out of the closed airspace
  function wayAround(a, b) {
    if (open_(a, b) || closedAt(a) || closedAt(b)) return [a, b];
    var N = [a].concat(WAY.filter(function (w) { return km(w, a) > 30 && km(w, b) > 30; }), [b]), n = N.length, dist = N.map(function () { return Infinity; }), prev = [], done = [];
    dist[0] = 0;
    for (var it = 0; it < n; it++) {
      var u = -1; for (var i = 0; i < n; i++) if (!done[i] && (u < 0 || dist[i] < dist[u])) u = i;
      if (u < 0 || dist[u] === Infinity) break; done[u] = true; if (u === n - 1) break;
      for (var v = 0; v < n; v++) { if (done[v]) continue; var w = km(N[u], N[v]); if (dist[u] + w < dist[v] && open_(N[u], N[v])) { dist[v] = dist[u] + w; prev[v] = u; } }
    }
    if (dist[n - 1] === Infinity) return [a, b];
    var out = [], c = n - 1; while (c != null) { out.unshift(N[c]); c = prev[c]; } return out;
  }
  // the whole way of a flight, through its hub when it has one stop, as points evenly spread along it
  /* how flights leave and reach Ben Gurion: out west over the sea, or for the east (the Gulf, Asia, Africa) south over the Negev
     to Eilat and on over Saudi Arabia */
  var TLVP = { la: 32.0114, lo: 34.8867 }, GATE_W = [{ la: 32.25, lo: 34.2 }], GATE_S = [{ la: 31.25, lo: 34.95 }, { la: 29.7, lo: 35.0 }];
  function isTLV(p) { return km(p, TLVP) < 40; }
  function gateFor(other) { var b = (bearing(TLVP, other) + 360) % 360; return b > 70 && b < 220 && km(TLVP, other) > 600 ? GATE_S : GATE_W; }
  // the corridors flights to Europe really fly after the coast: north-west past Cyprus and over Antalya for central and
  // eastern Europe, west past Rhodes and Athens for Italy, France and Spain
  function corridor(other) {
    var b = (bearing(TLVP, other) + 360) % 360, d = km(TLVP, other);
    if (b >= 315 && b <= 355 && d > 900) return [{ la: 33.9, lo: 33.2 }, { la: 35.2, lo: 31.9 }, { la: 36.8, lo: 30.6 }, { la: 39.6, lo: 28.9 }, { la: 42.2, lo: 25.9 }];
    if (b >= 268 && b < 315 && d > 1300) return [{ la: 33.3, lo: 32.0 }, { la: 35.0, lo: 28.6 }, { la: 37.2, lo: 24.0 }];
    return [];
  }
  // corners become curves, the way a plane turns (Chaikin), only if the curve stays out of the closed airspace
  function smooth(w) {
    if (w.length < 3) return w;
    var c = w;
    for (var it = 0; it < 3; it++) {
      var o = [c[0]];
      for (var i = 0; i + 1 < c.length; i++) { var a = c[i], b = c[i + 1]; o.push(along(a, b, 0.25), along(a, b, 0.75)); }
      o.push(c[c.length - 1]);
      // keep the very start and end straight: the runway and the airport
      o.splice(1, 1); o.splice(o.length - 2, 1); c = o;
    }
    for (var j = 0; j + 1 < c.length; j++) if (!open_(c[j], c[j + 1])) return w;
    return c;
  }
  function legWay(P, Q) {
    var head = [], tail = [], a = P, b = Q;
    if (isTLV(P)) { head = gateFor(Q).concat(gateFor(Q) === GATE_W ? corridor(Q).filter(function (w) { return km(w, Q) > 250; }) : []); a = head[head.length - 1]; }
    if (isTLV(Q)) { tail = gateFor(P).concat(gateFor(P) === GATE_W ? corridor(P).filter(function (w) { return km(w, P) > 250; }) : []).slice().reverse(); b = tail[0]; }
    var mid = wayAround(a, b);
    return smooth([P].concat(head, mid.slice(head.length ? 1 : 0, tail.length ? -1 : undefined), tail, [Q]).filter(function (p, i, l) { return !i || km(p, l[i - 1]) > 1; }));
  }
  function routeOf(A, B, fl) {
    var h = fl && +fl.tr >= 1 && HUB[(fl.air || '').toUpperCase()], hub = h && km({ la: h[0], lo: h[1] }, B) > 80 && km({ la: h[0], lo: h[1] }, A) > 80 ? { la: h[0], lo: h[1], code: h[2], n: h[3] } : null;
    var stops = hub ? [A, hub, B] : [A, B], pts = [];
    for (var i = 0; i + 1 < stops.length; i++) { var w = legWay(stops[i], stops[i + 1]); for (var j = 0; j + 1 < w.length; j++) pts.push([w[j], w[j + 1]]); }
    // smooth corners a little: each leg is a great circle, densified
    var dense = []; pts.forEach(function (s) { var n = Math.max(2, Math.ceil(km(s[0], s[1]) / 20)); for (var k = dense.length ? 1 : 0; k <= n; k++) dense.push(along(s[0], s[1], k / n)); });
    var cum = [0]; for (var q = 1; q < dense.length; q++) cum.push(cum[q - 1] + km(dense[q - 1], dense[q]));
    var total = cum[cum.length - 1], even = [];
    for (var e = 0, m = 0; e <= 256; e++) { var d = total * e / 256; while (m < cum.length - 2 && cum[m + 1] < d) m++; var f = cum[m + 1] > cum[m] ? (d - cum[m]) / (cum[m + 1] - cum[m]) : 0; even.push(along(dense[m], dense[m + 1], Math.max(0, Math.min(1, f)))); }
    return { pts: even, km: total, hub: hub };
  }
  function pathAt(F, f) { f = Math.max(0, Math.min(1, f)); var x = f * 256, i = Math.min(255, Math.floor(x)); return along(F.pts[i], F.pts[i + 1], x - i); }

  /* ---------- clocks: the departure is in Israel time ---------- */
  function tzOff(tz, date) {
    try {
      var p = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(date), g = function (t) { return +p.filter(function (x) { return x.type === t; })[0].value; };
      return (Date.UTC(g('year'), g('month') - 1, g('day'), g('hour'), g('minute')) - Math.floor(date.getTime() / 6e4) * 6e4) / 6e4;
    } catch (e) { return 0; }
  }
  function ilInstant(day, hhmm, tz) {
    var d = String(day || '').split('-').map(Number), t = String(hhmm || '').split(':').map(Number);
    if (d.length !== 3 || !d[0] || isNaN(t[0])) { var n = new Date(); d = [n.getFullYear(), n.getMonth() + 1, n.getDate() + 7]; if (isNaN(t[0])) t = [10, 0]; }
    var guess = Date.UTC(d[0], d[1] - 1, d[2], t[0], t[1] || 0); return new Date(guess - tzOff(tz || 'Asia/Jerusalem', new Date(guess)) * 6e4);
  }
  function clock(tz, date) { try { return new Intl.DateTimeFormat('he-IL', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(date); } catch (e) { return ''; } }
  function dur(min) { min = Math.max(0, Math.round(min)); var h = Math.floor(min / 60), m = min % 60; return h ? h + ':' + ('0' + m).slice(-2) + ' שע׳' : m + ' דק׳'; }
  function num(n) { return Math.round(n).toLocaleString('he-IL'); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  /* ---------- look ---------- */
  function css() {
    if (document.getElementById('jy-css')) return;
    var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = CSS; document.head.appendChild(l);
    var s = document.createElement('style'); s.id = 'jy-css';
    s.textContent = [
      '.jy{position:fixed;inset:0;z-index:2000;background:radial-gradient(1200px 700px at 50% 35%,#0E2C40 0,#06131D 60%,#03090F 100%);color:#fff;font:15px/1.45 Assistant,"Arial Hebrew",sans-serif;overscroll-behavior:contain}',
      '.jy:before{content:"";position:absolute;inset:0;background-image:radial-gradient(1px 1px at 12% 18%,#fff8 50%,#0000),radial-gradient(1px 1px at 72% 12%,#fff6 50%,#0000),radial-gradient(1.5px 1.5px at 38% 8%,#fff9 50%,#0000),radial-gradient(1px 1px at 88% 34%,#fff5 50%,#0000),radial-gradient(1px 1px at 22% 44%,#fff4 50%,#0000),radial-gradient(1.5px 1.5px at 58% 26%,#fff7 50%,#0000);pointer-events:none}',
      '.jy-map{position:absolute;inset:0}',
      '.jy-map .maplibregl-ctrl-attrib{font-size:10px}',
      '.jy-top{position:absolute;top:0;inset-inline:0;display:flex;gap:8px;align-items:center;padding:calc(env(safe-area-inset-top,0px) + 10px) 12px 8px;pointer-events:none;z-index:3}',
      '.jy-top>*{pointer-events:auto}',
      '.jy-x{flex:none;width:42px;height:42px;border-radius:50%;border:0;background:#071924cc;color:#fff;font-size:20px;backdrop-filter:blur(6px);cursor:pointer}',
      '.jy-chips{display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;padding:2px}',
      '.jy-chips::-webkit-scrollbar{display:none}',
      '.jy-chips button{flex:none;border:1px solid #ffffff38;background:#071924b3;color:#fff;border-radius:999px;padding:8px 14px;font:600 14px Rubik,Assistant,sans-serif;backdrop-filter:blur(6px);cursor:pointer}',
      '.jy-chips button[aria-pressed="true"]{background:#FFB23F;border-color:#FFB23F;color:#14202A}',
      '.jy button:focus-visible,.jy a:focus-visible,.jy input:focus-visible{outline:3px solid #FFB23F;outline-offset:2px}',
      '.jy-load{position:absolute;inset:0;display:grid;place-items:center;font:600 16px Rubik,Assistant,sans-serif;color:#cfe6ec;z-index:1}',
      '.jy-load[hidden]{display:none}',
      '.jy-sheet{position:absolute;bottom:0;inset-inline:0;padding:0 12px calc(env(safe-area-inset-bottom,0px) + 12px);display:flex;flex-direction:column;align-items:center;gap:8px;pointer-events:none;z-index:3}',
      '.jy-sheet>*{pointer-events:auto;width:100%;max-width:560px}',
      /* the flight: a boarding pass */
      '.jy-pass{background:#FFFDF7;color:#0E1E33;border-radius:18px;box-shadow:0 14px 44px #0008;overflow:hidden}',
      '.jy-pass .hd{display:flex;justify-content:space-between;align-items:center;background:#1B4F8F;color:#fff;padding:8px 16px;font:600 13px Rubik,Assistant,sans-serif}',
      '.jy-pass .jy-rt{display:grid;grid-template-columns:auto 1fr auto;align-items:end;gap:10px;padding:12px 16px 6px}',
      '.jy-pass .ap b{display:block;font:800 30px/1 Rubik,Assistant,sans-serif;letter-spacing:.02em}',
      '.jy-pass .ap span{font-size:13px;color:#5A6A80}',
      '.jy-pass .ap:last-child{text-align:left}',
      '.jy-pass .trk{position:relative;height:30px;margin-bottom:14px;border-bottom:2px dashed #B8CBD0}',
      '.jy-pass .trk i{position:absolute;bottom:-11px;inset-inline-start:0;width:22px;height:22px;transform:rotate(-90deg);transition:none}',
      '.jy-pass .trk i svg{display:block;width:22px;height:22px;fill:#1B4F8F}',
      '.jy-pass .trk s{position:absolute;bottom:-2px;inset-inline-start:0;height:2px;background:#FFB23F;text-decoration:none}',
      '.jy-aph{padding:0 16px 8px}.jy-aph .im{height:132px;border-radius:12px;background:#1B4F8F center/cover}.jy-aph .cap{margin-top:6px;font:700 14px Rubik,Assistant,sans-serif;color:#0E1E33}.jy-aph .cr{margin:2px 0 0;font-size:11px;color:#6B7A8C}.jy-aph[hidden]{display:none}',
      '.jy-pass .pf{height:14px;margin:0 -2px;background:radial-gradient(circle at 0 50%,#06131D 7px,#0000 7.5px),radial-gradient(circle at 100% 50%,#06131D 7px,#0000 7.5px);position:relative}',
      '.jy-pass .pf:after{content:"";position:absolute;top:50%;inset-inline:14px;border-top:2px dashed #D9E3E5}',
      '.jy-pass .bd{display:grid;grid-template-columns:96px 1fr;gap:14px;padding:6px 16px 4px;align-items:center}',
      '.jy-pass .st{display:grid;gap:3px;font-size:14px}',
      '.jy-pass .st b{font:700 15px Rubik,Assistant,sans-serif}',
      '.jy-pass .st .jy-big{font:800 22px/1.1 Rubik,Assistant,sans-serif;color:#1B4F8F}',
      '.jy-pass .st small{color:#5A6A80;font-size:13px}',
      '.jy-pass .sun{margin:6px 16px 0;padding:8px 10px;border-radius:10px;background:#FFF3D6;color:#6A4A00;font-size:13.5px}',
      '.jy-ctl{display:flex;align-items:center;gap:12px;padding:10px 16px 14px}',
      '.jy-play{flex:none;width:48px;height:48px;border-radius:50%;border:0;background:#FFB23F;color:#14202A;cursor:pointer;display:grid;place-items:center;box-shadow:0 4px 12px #FFB23F66}',
      '.jy-play svg{width:22px;height:22px;fill:currentColor}',
      '.jy-ctl input{flex:1;accent-color:#1B4F8F;height:28px}',
      '.jy-ctl .ghost{flex:none;border:1px solid #CFDCDF;background:#fff;color:#0E1E33;border-radius:999px;padding:6px 12px;font:600 13px Rubik,Assistant,sans-serif;cursor:pointer}',
      /* the window */
      '.jy-win{position:relative;width:96px;height:124px;border-radius:44px/52px;overflow:hidden;border:7px solid #E8EEF0;box-shadow:inset 0 0 18px #0006,0 2px 0 #C9D4D7;background:linear-gradient(var(--s1,#2E7FD0),var(--s2,#9ED4F5))}',
      '.jy-win .stars{position:absolute;inset:0;opacity:var(--night,0);background-image:radial-gradient(1px 1px at 20% 20%,#fff 50%,#0000),radial-gradient(1px 1px at 70% 30%,#fff 50%,#0000),radial-gradient(1px 1px at 45% 12%,#fff 50%,#0000),radial-gradient(1px 1px at 80% 55%,#fffa 50%,#0000),radial-gradient(1px 1px at 30% 50%,#fffa 50%,#0000)}',
      '.jy-win .sunb{position:absolute;left:58%;top:var(--sy,30%);width:18px;height:18px;margin:-9px;border-radius:50%;background:radial-gradient(#FFF7D1,var(--sc,#FFD45A));box-shadow:0 0 18px 6px var(--sg,#FFE28A88);opacity:var(--so,1)}',
      '.jy-win .gr{position:absolute;inset:auto 0 0 0;height:30%;background:var(--g,#2A78A8);transition:background .6s}',
      '.jy-win .cl{position:absolute;height:12px;border-radius:12px;background:#fff;opacity:var(--co,.9);filter:blur(1px);animation:jycl 7s linear infinite;animation-play-state:var(--run,paused)}',
      '.jy-win .cl:nth-child(3){top:58%;width:46px;animation-duration:6s}',
      '.jy-win .cl:nth-child(4){top:68%;width:30px;animation-duration:4.5s;animation-delay:-2s}',
      '.jy-win .cl:nth-child(5){top:48%;width:24px;animation-duration:9s;animation-delay:-5s;opacity:calc(var(--co,.9)*.6)}',
      '@keyframes jycl{from{transform:translateX(130px)}to{transform:translateX(-80px)}}',
      /* landing */
      '.jy-land{background:#FFFDF7;color:#0E1E33;border-radius:18px;overflow:hidden;box-shadow:0 14px 44px #0008}',
      '.jy-land .im{aspect-ratio:16/7;background:linear-gradient(135deg,#1B4F8F,#3BA6B5) center/cover}',
      '.jy-land .in{padding:12px 16px 14px;display:grid;gap:8px}',
      '.jy-land h2{margin:0;font:800 22px Rubik,Assistant,sans-serif}',
      '.jy-go{border:0;border-radius:12px;background:#1B4F8F;color:#fff;font:700 16px Rubik,Assistant,sans-serif;padding:12px 16px;cursor:pointer}',
      /* the days: postcards */
      '.jy-bar{display:flex;gap:8px;align-items:center}',
      '.jy-bar .lbl{flex:1;font:700 15px Rubik,Assistant,sans-serif;text-shadow:0 1px 6px #000c}',
      '.jy-bar .ghost{border:1px solid #ffffff50;background:#071924c0;color:#fff;border-radius:999px;padding:8px 12px;font:600 13px Rubik,Assistant,sans-serif;backdrop-filter:blur(6px);cursor:pointer}',
      '.jy-cards{display:flex;gap:10px;overflow-x:auto;scroll-snap-type:x mandatory;padding:4px 2px 2px;scrollbar-width:none}',
      '.jy-cards::-webkit-scrollbar{display:none}',
      '.jy-pc{flex:none;width:min(78vw,300px);scroll-snap-align:center;background:#FFFDF7;color:#0E1E33;border-radius:16px;overflow:hidden;box-shadow:0 10px 30px #0007;transition:transform .35s,box-shadow .35s;cursor:pointer;position:relative}',
      '.jy-pc[aria-current="true"]{transform:translateY(-6px);box-shadow:0 16px 40px #000a,0 0 0 3px #FFB23F}',
      '.jy-pc .jy-ph{position:relative;aspect-ratio:16/9;background:linear-gradient(135deg,#1B4F8F,#3BA6B5);display:grid;place-items:center;font-size:40px}',
      '.jy-pc .jy-ph img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}',
      '.jy-pc .stamp{z-index:2;position:absolute;top:8px;inset-inline-start:8px;width:38px;height:38px;border-radius:50%;background:#FFFDF7;color:#1B4F8F;display:grid;place-items:center;font:800 17px Rubik,Assistant,sans-serif;border:2px dashed #1B4F8F;transform:rotate(-8deg);box-shadow:0 2px 6px #0004}',
      '.jy-pc .bd{padding:10px 12px 12px;display:grid;gap:4px}',
      '.jy-pc .tm{font:700 13px Rubik,Assistant,sans-serif;color:#1B4F8F}',
      '.jy-pc h3{margin:0;font:800 17px/1.25 Rubik,Assistant,sans-serif}',
      '.jy-pc p{margin:0;font-size:13.5px;color:#36525B}',
      '.jy-pc .leg{color:#6A4A00}',
      '.jy-pc .jy-row{display:flex;gap:8px;margin-top:4px}',
      '.jy-pc .jy-row a{flex:1;text-align:center;border-radius:10px;padding:8px;background:#1B4F8F;color:#fff;font:700 14px Rubik,Assistant,sans-serif;text-decoration:none}',
      '.jy-pc .jy-row a.l{background:#E6EDF8;color:#1B4F8F}',
      '.jy .cr{font-size:11px;color:#6B8189;margin:0}',
      '.jy .cr a{color:inherit}',
      /* map markers */
      '.jy-apt{font:800 13px Rubik,Assistant,sans-serif;color:#14202A;background:#FFB23F;border-radius:8px;padding:3px 7px;box-shadow:0 2px 8px #0006}',
      '.jy-pin{width:46px;height:46px;border-radius:50%;border:3px solid #fff;background:#1B4F8F center/cover;box-shadow:0 4px 12px #0007;display:grid;place-items:center;color:#fff;font:800 16px Rubik,Assistant,sans-serif;cursor:pointer;transform:scale(.85);transition:transform .35s cubic-bezier(.3,1.6,.5,1)}',
      '.jy-pin.on{transform:scale(1.18);border-color:#FFB23F}',
      '.jy-pin b{display:none!important}.jy-pin.has b{display:grid!important}',
      '.jy-pin b{position:absolute;top:-6px;inset-inline-end:-6px;min-width:20px;height:20px;border-radius:10px;background:#FFB23F;color:#14202A;font-size:12px;display:grid;place-items:center;padding:0 4px}',
      '.jy-pin.h{background:#14202A;font-size:20px}',
      '.jy-recording .jy-chips{visibility:hidden}',
      '.jy-vid{background:#FFFDF7;color:#0E1E33;border-radius:18px;box-shadow:0 14px 44px #0008;padding:12px;display:grid;gap:10px}',
      '.jy-vid video{width:100%;max-height:46vh;border-radius:12px;background:#000;object-fit:contain}',
      '.jy-vid h2{margin:0;font:800 19px Rubik,Assistant,sans-serif}',
      '.jy-vid .bar{height:8px;border-radius:4px;background:#E6EDF8;overflow:hidden}.jy-vid .bar i{display:block;height:100%;width:0;background:#1B4F8F}',
      '.jy-vid .two{display:grid;grid-template-columns:1fr 1fr;gap:8px}',
      '.jy-vid a.jy-go{text-align:center;text-decoration:none}',
      '.jy-note{background:#071924d9;color:#fff;border-radius:12px;padding:10px 14px;font-size:14px;text-align:center}',
      '@media (min-width:700px){.jy-pc{width:260px}}',
      '@media (prefers-reduced-motion:reduce){.jy-win .cl{animation:none}.jy-pin,.jy-pc{transition:none}}'
    ].join('\n');
    document.head.appendChild(s);
  }
  var PLANE_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5Z"/></svg>';
  var PLAY = '<svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>', PAUSE = '<svg viewBox="0 0 24 24"><path d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg>';

  // the plane on the map, drawn once (nose up; the map turns it to its heading)
  function planeImage() {
    var c = document.createElement('canvas'), s = 96; c.width = c.height = s; var g = c.getContext('2d');
    g.translate(s / 2, s / 2); g.scale(s / 26, s / 26); g.translate(-12, -12.5);
    var p = new Path2D('M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5Z');
    g.shadowColor = 'rgba(0,0,0,.45)'; g.shadowBlur = 3; g.shadowOffsetY = 1.2; g.fillStyle = '#FFFFFF'; g.fill(p);
    g.shadowColor = 'transparent'; g.lineWidth = 1.1; g.strokeStyle = '#1B4F8F'; g.stroke(p);
    return g.getImageData(0, 0, s, s);
  }

  /* ---------- state ---------- */
  var J = null, MLP = null;
  function lib() {
    if (!MLP) MLP = import(LIB).catch(function (e) { MLP = null; throw e; });
    return MLP;
  }
  function webgl() { try { var c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch (e) { return false; } }

  function open(data) {
    if (J) close(true);
    css();
    var el = document.createElement('div');
    el.className = 'jy'; el.dir = 'rtl'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-label', (data.flight ? 'הטיסה והמסלול ב' : 'המסלול ב') + data.dest.n);
    el.innerHTML = '<div class="jy-map"></div><div class="jy-load" role="status">מכינים את המפה…</div>'
      + '<div class="jy-top"><button class="jy-x" aria-label="סגירה">✕</button><div class="jy-chips" role="group" aria-label="חלקי הטיול"></div><button class="jy-x jy-sat" aria-label="תצלום לוויין" aria-pressed="false" title="תצלום לוויין">🛰️</button></div>'
      + '<div class="jy-sheet" aria-live="polite"></div>';
    document.body.appendChild(el);
    J = { data: data, el: el, map: null, mode: null, photos: {}, city: null, raf: 0, timers: [], markers: [], ret: document.activeElement, prevOverflow: document.body.style.overflow };
    document.body.style.overflow = 'hidden';
    try { history.pushState({ jy: 1 }, '', '#journey'); J.pushed = true; } catch (e) {}
    el.querySelector('.jy-x').onclick = function () { close(); };
    // the ground from space (Sentinel-2 cloudless by EOX, Copernicus data), under the names and the routes
    el.querySelector('.jy-sat').onclick = function () {
      var m = J && J.map, b = this; if (!m || !m.isStyleLoaded()) return; var on = b.getAttribute('aria-pressed') !== 'true';
      if (on && !m.getSource('jy-sat')) { m.addSource('jy-sat', { type: 'raster', tiles: ['https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2024_3857/default/g/{z}/{y}/{x}.jpg'], tileSize: 256, maxzoom: 15, attribution: 'Sentinel-2 cloudless 2024 by EOX (Copernicus)' }); var fs = m.getStyle().layers.filter(function (l) { return l.type === 'symbol'; })[0]; m.addLayer({ id: 'jy-sat', type: 'raster', source: 'jy-sat', paint: { 'raster-fade-duration': 250 } }, fs && fs.id); }
      if (m.getLayer('jy-sat')) m.setLayoutProperty('jy-sat', 'visibility', on ? 'visible' : 'none'); b.setAttribute('aria-pressed', String(on)); b.style.background = on ? '#FFB23F' : '';
    };
    J.key = function (e) { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', J.key);
    chips();
    el.querySelector('.jy-x').focus();
    loadPhotos();
    var start = data.start === 'flight' && data.flight ? 'flight' : Math.max(0, Math.min(data.days.length - 1, +data.start || 0));
    if (!webgl()) { noMap('המכשיר הזה לא מציג מפות תלת־ממד, אבל אפשר לעבור על הטיול כאן.'); go(start); return; }
    go(start);
    lib().then(function (ml) {
      if (!J || J.el !== el) return;
      var first = start === 'flight' ? { center: mid(TLV, data.dest), zoom: 2.4 } : { center: [data.hotel.lo, data.hotel.la], zoom: 12 };
      // Hebrew needs the right-to-left plugin (MapLibre's own, BSD), once per page
      if (!lib.rtl) { lib.rtl = 1; try { var r = ml.setRTLTextPlugin(RTL, false); if (r && r.catch) r.catch(function () {}); } catch (e) {} }
      var map = new ml.Map({ container: el.querySelector('.jy-map'), style: STYLE, center: first.center, zoom: first.zoom, attributionControl: { compact: true }, maxPitch: 70, fadeDuration: 0, canvasContextAttributes: { preserveDrawingBuffer: true } });
      J.ml = ml; J.map = map;
      map.on('style.load', function () {
        try { map.setProjection({ type: 'globe' }); } catch (e) {}
        try { map.setSky({ 'sky-color': '#0E2C40', 'horizon-color': '#9AD1E0', 'fog-color': '#BFE3EA', 'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 1, 5, 1, 8, 0] }); } catch (e) {}
        hebrew(map);
        layers(map);
        el.querySelector('.jy-load').hidden = true;
        if (!J.f || !J.f.playing) go(J.mode == null ? start : J.mode, true);
      });
      map.on('error', function () { if (!map.isStyleLoaded() && J && J.el === el && !J.styleFailed) { J.styleFailed = true; noMap('המפה לא נטענה כרגע (אין חיבור?). אפשר לעבור על הטיול כאן.'); } });
      var user = function (e) { if (e.originalEvent && J && J.f) J.f.follow = false; };
      map.on('dragstart', user); map.on('zoomstart', user); map.on('rotatestart', user);
    }, function () { noMap('המפה לא נטענה כרגע. אפשר לעבור על הטיול כאן.'); });
  }
  function noMap(msg) { if (!J) return; var l = J.el.querySelector('.jy-load'); l.hidden = false; l.textContent = msg; l.style.alignItems = 'start'; l.style.paddingTop = '90px'; J.noMap = true; }
  function mid(a, b) { var m = along(a, b, 0.5); return [m.lo, m.la]; }

  function close(quiet) {
    if (!J) return;
    stop();
    try { if (J.map) J.map.remove(); } catch (e) {}
    (J.urls || []).forEach(function (u) { try { URL.revokeObjectURL(u); } catch (e) {} });
    J.el.remove(); document.body.style.overflow = J.prevOverflow || ''; document.removeEventListener('keydown', J.key);
    var ret = J.ret, pushed = J.pushed; J = null;
    if (!quiet && pushed && location.hash === '#journey') { try { history.back(); } catch (e) {} }
    if (ret && ret.focus) try { ret.focus(); } catch (e) {}
  }
  window.addEventListener('popstate', function () { if (J && location.hash !== '#journey') { J.pushed = false; close(true); } });

  function stop() {
    if (!J) return;
    if (J.rec && J.rec.r && J.rec.r.state === 'recording') { J.rec.cancel = true; try { J.rec.r.stop(); } catch (e) {} }
    cancelAnimationFrame(J.raf); J.raf = 0;
    J.timers.forEach(clearTimeout); J.timers = [];
    if (J.f) J.f.playing = false;
    if (J.dayRun) J.dayRun.on = false;
  }
  function later(fn, ms) { var t = setTimeout(fn, ms); J.timers.push(t); return t; }

  function chips() {
    var d = J.data, h = '';
    if (d.flight) h += '<button data-m="flight">✈️ ' + (hasRet(d) ? 'הלוך' : 'הטיסה') + '</button>' + (hasRet(d) ? '<button data-m="ret">✈️ חזור</button>' : '');
    d.days.forEach(function (x, i) { h += '<button data-m="' + i + '">' + esc(x.short || ('יום ' + (i + 1))) + '</button>'; });
    var c = J.el.querySelector('.jy-chips'); c.innerHTML = h;
    c.onclick = function (e) { var b = e.target.closest('button'); if (!b) return; go(b.dataset.m === 'flight' || b.dataset.m === 'ret' ? b.dataset.m : +b.dataset.m); };
  }
  function markChip() {
    J.el.querySelectorAll('.jy-chips button').forEach(function (b) { var on = String(J.mode) === b.dataset.m; b.setAttribute('aria-pressed', on ? 'true' : 'false'); if (on && b.scrollIntoView) b.scrollIntoView({ inline: 'center', block: 'nearest' }); });
  }

  // a destination missing from the list: a fixed zone from its longitude, close enough for the clock on the pass
  function tzOf(code, lo) { if (TZ[code]) return TZ[code]; var h = Math.round((+lo || 0) / 15); return h === 2 ? 'Asia/Jerusalem' : 'Etc/GMT' + (h > 0 ? '-' : '+') + Math.abs(h); }
  function hasRet(d) { return !!(d.flight && d.flight.ret && d.flight.ret.dep); }
  function go(mode, again) {
    if (!J) return;
    if (!again && J.mode === mode) return;
    stop(); clearDay(); J.mode = mode; markChip();
    if (mode === 'flight' || mode === 'ret') { J.leg = mode === 'ret' ? 'ret' : 'out'; flight(); } else day(mode);
  }

  /* ---------- map layers ---------- */
  // place names in Hebrew wherever the map has one (countries, cities, seas); elsewhere the local name as before
  function hebrew(map) {
    map.getStyle().layers.forEach(function (l) {
      if (l.type !== 'symbol' || !l.layout || !l.layout['text-field']) return;
      var f = l.layout['text-field']; if (JSON.stringify(f).indexOf('"name') < 0) return;
      try { map.setLayoutProperty(l.id, 'text-field', ['coalesce', ['get', 'name:he'], f]); } catch (e) {}
    });
  }
  var EMPTY = { type: 'FeatureCollection', features: [] };
  function layers(map) {
    try { map.addImage('jy-plane', planeImage(), { pixelRatio: 2 }); } catch (e) {}
    ['jy-night', 'jy-route', 'jy-done', 'jy-plane', 'jy-day', 'jy-dayd'].forEach(function (id) { if (!map.getSource(id)) map.addSource(id, { type: 'geojson', data: EMPTY }); });
    map.addLayer({ id: 'jy-night', type: 'fill', source: 'jy-night', paint: { 'fill-color': '#04101C', 'fill-opacity': 0.38 } });
    map.addLayer({ id: 'jy-route', type: 'line', source: 'jy-route', layout: { 'line-cap': 'round' }, paint: { 'line-color': '#FFFFFF', 'line-opacity': 0.75, 'line-width': 2, 'line-dasharray': [1.5, 2] } });
    map.addLayer({ id: 'jy-done', type: 'line', source: 'jy-done', layout: { 'line-cap': 'round' }, paint: { 'line-color': '#FFB23F', 'line-width': 4 } });
    map.addLayer({ id: 'jy-day', type: 'line', source: 'jy-day', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#1B4F8F', 'line-opacity': 0.55, 'line-width': 3, 'line-dasharray': [1, 1.6] } });
    map.addLayer({ id: 'jy-dayc', type: 'line', source: 'jy-dayd', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#FFFFFF', 'line-width': 9 } });
    map.addLayer({ id: 'jy-dayd', type: 'line', source: 'jy-dayd', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#1B4F8F', 'line-width': 5 } });
    map.addLayer({ id: 'jy-plane', type: 'symbol', source: 'jy-plane', layout: { 'icon-image': 'jy-plane', 'icon-rotate': ['get', 'b'], 'icon-rotation-alignment': 'map', 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'icon-size': ['interpolate', ['linear'], ['zoom'], 1, 0.6, 5, 0.9, 10, 1.1] } });
    // what lies under the plane: the water layers and the place names of the style
    J.water = map.getStyle().layers.filter(function (l) { return l.type === 'fill' && l['source-layer'] === 'water'; }).map(function (l) { return l.id; });
    J.places = map.getStyle().layers.filter(function (l) { return l.type === 'symbol' && (l['source-layer'] === 'place' || l['source-layer'] === 'water_name'); }).map(function (l) { return l.id; });
  }
  function setData(id, data) { var s = J.map && J.map.getSource && J.map.getSource(id); if (s) s.setData(data); }
  function line(coords) { return { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: coords } }; }
  function ready() { return J && J.map && !J.noMap && J.map.getSource && J.map.getSource('jy-route'); }
  function marker(el, ll) { if (!ready()) return null; var m = new J.ml.Marker({ element: el }).setLngLat(ll).addTo(J.map); J.markers.push(m); return m; }
  function clearMarkers() { (J.markers || []).forEach(function (m) { m.remove(); }); J.markers = []; }
  // the map keeps the part under the top bar and the bottom panel as padding, so its centre is the visible middle
  function pad() { var s = J.el.querySelector('.jy-sheet'), h = s ? s.getBoundingClientRect().height : 0; return { top: 70, bottom: Math.min(innerHeight * 0.6, h + 16), left: 0, right: 0 }; }
  function syncPad() { if (ready()) J.map.setPadding(pad()); }

  /* ---------- the flight ---------- */
  function flight() {
    var d = J.data, fl = d.flight, code = (d.dest.code || '').toUpperCase(), rt = J.leg === 'ret' && hasRet(d);
    var tz = tzOf(code, d.dest.lo), DST = { la: d.dest.la, lo: d.dest.lo }, A = rt ? DST : TLV, B = rt ? TLV : DST;
    var F = J.f = rt ? makeFlight(DST, TLV, fl.ret.date, fl.ret.dep || '18:00', tz || 'Asia/Jerusalem', fl.ret.dur > 20 ? fl.ret.dur : (fl.dur > 20 ? fl.dur : 0), code, 'TLV', tz, fl.ret.air ? fl.ret : fl)
      : makeFlight(A, B, fl.date, fl.dep, 'Asia/Jerusalem', fl.dur > 20 ? fl.dur : 0, 'TLV', code, tz, fl), mins = F.mins, dep = F.dep;
    F.rt = rt; F.fromN = rt ? d.dest.n : 'נתב״ג'; F.toN = rt ? 'נתב״ג' : d.dest.n; F.no = rt ? (fl.ret.no || '') : (fl.no || '');
    F.sun = sunStory(F);
    var depIL = clock(rt && tz ? tz : 'Asia/Jerusalem', dep), arr = new Date(dep.getTime() + mins * 6e4);
    var sheet = J.el.querySelector('.jy-sheet');
    sheet.innerHTML = '<div class="jy-pass">'
      + '<div class="hd"><span>HaniaGo · ' + (rt ? 'טיסת חזור' : 'טיסה ל' + esc(d.dest.n)) + (F.no ? ' · ' + esc(F.no) : '') + '</span><span>' + esc(dayText(dep)) + '</span></div>'
      + '<div class="jy-rt"><div class="ap"><b>' + esc(F.cA || '✈') + '</b><span>' + esc(F.fromN) + ' ' + depIL + '</span></div><div class="trk"><s></s><i>' + PLANE_SVG + '</i></div><div class="ap"><b>' + esc(F.cB || '✈') + '</b><span>' + esc(F.toN) + ' ' + clock(rt ? 'Asia/Jerusalem' : (tz || 'Asia/Jerusalem'), arr) + '</span></div></div>'
      + '<div class="jy-aph" data-aph hidden></div>'
      + (F.hub ? '<p class="sun" style="background:#E6EDF8;color:#0B5A66;margin-top:0">🛬 עצירה ב' + esc(F.hub.n) + ' (' + F.hub.code + ') בדרך. הזמן כולל את העצירה.</p>' : '')
      + '<div class="pf" aria-hidden="true"></div>'
      + '<div class="bd"><div class="jy-win" aria-hidden="true"><i class="stars"></i><i class="sunb"></i><i class="cl"></i><i class="cl"></i><i class="cl"></i><i class="gr"></i></div>'
      + '<div class="st"><span class="jy-big" data-k="t"></span><small data-k="t2"></small><b data-k="d"></b><small data-k="u"></small></div></div>'
      + (F.sun ? '<p class="sun">' + esc(F.sun) + '</p>' : '')
      + (F.guess ? '<p class="sun" style="background:#E6EDF8;color:#0B5A66">השעה היא לדוגמה (10:00). בוחרים טיסה במסך הטיסה, וכאן יופיעו השעות שלכם.</p>' : '')
      + '<div class="jy-ctl"><button class="jy-play" aria-label="המראה">' + PLAY + '</button><input type="range" min="0" max="1000" value="0" aria-label="איפה המטוס בטיסה"><button class="ghost" data-a="rec" aria-label="סרטון של כל הטיול לשיתוף">🎬 סרטון</button></div></div>';
    var btn = sheet.querySelector('.jy-play'), rng = sheet.querySelector('input');
    btn.onclick = function () { F.playing ? pause() : play(); };
    rng.oninput = function () { pause(); F.p = rng.value / 1000; F.follow = true; at(F.p, true); };
    sheet.querySelector('[data-a="rec"]').onclick = record;
    if (ready()) {
      setData('jy-route', line(F.line));
      var a1 = document.createElement('div'); a1.className = 'jy-apt'; a1.textContent = F.cA || 'TLV'; marker(a1, [A.lo, A.la]);
      if (F.hub) { var ah = document.createElement('div'); ah.className = 'jy-apt'; ah.style.background = '#fff'; ah.textContent = F.hub.code; marker(ah, [F.hub.lo, F.hub.la]); }
      var a2 = document.createElement('div'); a2.className = 'jy-apt'; a2.textContent = F.cB || d.dest.n; marker(a2, [B.lo, B.la]);
      var b = new J.ml.LngLatBounds(); F.line.forEach(function (c) { b.extend(c); });
      J.map.setPitch(0); syncPad(); J.map.fitBounds(b, { padding: 36, maxZoom: 5, duration: REDUCE ? 0 : 1600 });
    }
    at(0, true); airPhoto();
  }
  // the airport the leg leaves from, shown on the pass before take-off (free licence, credited)
  function airOf(rt, arrive) { var code = (J.data.dest.code || '').toUpperCase(), a = J.air || {}; return (arrive ? !rt : rt) ? a[code] : a.TLV; }
  function airPhoto() {
    if (!J || !J.f) return; var n = J.el.querySelector('[data-aph]'); if (!n) return;
    var F = J.f, ph = airOf(F.rt, false);
    if (F.p > 0 || !ph || !ph.src) { n.hidden = true; return; }
    n.hidden = false;
    n.innerHTML = '<div class="im" role="img" aria-label="' + esc(ph.title || F.fromN) + '" style="background-image:url(\'' + esc(ph.src) + '\')"></div><div class="cap"><b>' + (F.rt ? 'יוצאים מ' : 'יוצאים מ') + esc(ph.title || ('נמל התעופה של ' + F.fromN)) + '</b></div><p class="cr">' + creditIn(ph) + '</p>';
  }
  function dayText(date) { try { return date.toLocaleDateString('he-IL', { weekday: 'short', day: 'numeric', month: 'numeric', timeZone: 'Asia/Jerusalem' }); } catch (e) { return ''; } }
  // sunset or sunrise seen from the window on the way, worked out from the sun over the plane
  function sunStory(F) {
    var prev = null, ev = null, n = 120, up = 0;
    for (var i = 0; i <= n; i++) {
      var f = i / n, t = new Date(F.dep.getTime() + f * F.mins * 6e4), a = sunAlt(pathAt(F, f), t);
      if (a > 0) up++;
      if (prev != null && !ev && (prev > 0) !== (a > 0)) ev = { set: prev > 0, t: t, f: f };
      prev = a;
    }
    if (ev) {
      // which side of the plane the sun is on: its direction against the plane's heading
      var pos = pathAt(F, ev.f), hd = bearing(pos, pathAt(F, Math.min(1, ev.f + 0.01))), rel = (bearing(pos, subsolar(ev.t)) - hd + 360) % 360;
      var side = rel < 20 || rel > 340 ? 'קדימה, מול המטוס' : rel < 180 ? 'בצד ימין של המטוס' : 'בצד שמאל של המטוס';
      return (ev.set ? '🌅 שקיעה מהחלון' : '🌄 זריחה מהחלון') + ' בסביבות ' + clock('Asia/Jerusalem', ev.t) + ' (שעון ישראל). השמש תהיה ' + side + (rel < 20 || rel > 340 ? '.' : ': כדאי לבקש מושב ליד חלון בצד הזה.');
    }
    return up > n / 2 ? '☀️ טסים באור יום כל הדרך.' : '🌙 טסים בחושך כל הדרך: ליד החלון רואים כוכבים ואורות של ערים.';
  }
  function play() {
    var F = J.f; if (!F) return;
    if (F.p >= 1) F.p = 0;
    F.playing = true; F.follow = true; cancelAnimationFrame(J.raf); setPlay(true);
    var ap = J.el.querySelector('[data-aph]'); if (ap) ap.hidden = true;
    if (ready()) J.map.stop();
    var last = 0;
    var tick = function (now) {
      if (!J || !F.playing) return;
      if (!last) last = now;
      F.p = Math.max(0, Math.min(1, F.p + Math.max(0, now - last) / FLY_MS)); last = now;
      try { at(F.p); } catch (e) {}
      if (F.p >= 1) { F.playing = false; setPlay(false); land(); return; }
      J.raf = requestAnimationFrame(tick);
    };
    J.raf = requestAnimationFrame(tick);
  }
  function pause() { if (!J || !J.f) return; J.f.playing = false; cancelAnimationFrame(J.raf); setPlay(false); }
  function setPlay(on) {
    var b = J.el.querySelector('.jy-play'); if (b) { b.innerHTML = on ? PAUSE : PLAY; b.setAttribute('aria-label', on ? 'עצירה' : (J.f && J.f.p > 0 && J.f.p < 1 ? 'המשך' : 'המראה')); }
    var w = J.el.querySelector('.jy-win'); if (w) w.style.setProperty('--run', on ? 'running' : 'paused');
  }
  // the plane at a fraction of the flight: the map, the pass and the window
  function at(p, force) {
    var F = J.f; if (!F) return;
    var pos = pathAt(F, p), nxt = pathAt(F, Math.min(1, p + 0.004)), prv = pathAt(F, Math.max(0, p - 0.004));
    var hd = bearing(p < 1 ? pos : prv, p < 1 ? nxt : pos), t = new Date(F.dep.getTime() + p * F.mins * 6e4);
    F.pos = pos;
    if (ready()) {
      var k = Math.floor(p * 256), lo0 = F.line[k][0], plo = pos.lo + 360 * Math.round((lo0 - pos.lo) / 360), done = F.line.slice(0, k + 1).concat([[plo, pos.la]]);
      setData('jy-done', line(done));
      var lo = done[done.length - 1][0];
      setData('jy-plane', { type: 'Feature', properties: { b: hd }, geometry: { type: 'Point', coordinates: [lo, pos.la] } });
      var bucket = Math.floor(t.getTime() / 6e5);
      if (bucket !== F.nightAt) { F.nightAt = bucket; setData('jy-night', nightPoly(t)); }
      if (F.playing && F.follow && !REDUCE) J.map.jumpTo({ center: [lo, pos.la] });
    }
    // the pass
    var el = J.el, q = function (k) { return el.querySelector('[data-k="' + k + '"]'); };
    var rng = el.querySelector('.jy-ctl input'); if (rng && force !== true) rng.value = Math.round(p * 1000);
    var trk = el.querySelector('.jy-pass .trk'); if (trk) { trk.querySelector('i').style.insetInlineStart = 'calc((100% - 22px) * ' + p.toFixed(4) + ')'; trk.querySelector('s').style.width = (p * 100) + '%'; }
    if (q('t')) q('t').textContent = 'בישראל ' + clock('Asia/Jerusalem', t);
    if (q('t2')) q('t2').textContent = F.tz && F.tz !== 'Asia/Jerusalem' ? 'ב' + J.data.dest.n + ' ' + clock(F.tz, t) : '';
    if (q('d')) q('d').textContent = p <= 0 ? 'לפני ההמראה · ' + num(F.dist) + ' ק״מ, ' + dur(F.mins) : p >= 1 ? 'נחתתם ב' + F.toN + '!' : 'עוד ' + dur(F.mins * (1 - p)) + ' · ' + num(F.dist * p) + ' מתוך ' + num(F.dist) + ' ק״מ';
    var aph = el.querySelector('[data-aph]'); if (aph && p > 0) aph.hidden = true;
    under(p, pos, force);
    win(sunAlt(pos, t), F.under === 'ים' ? 'sea' : F.under === 'יבשה' ? 'land' : 'sea');
  }
  // what is under the plane, read from the map itself (water or land, and the nearest name on the map)
  function under(p, pos, force) {
    var F = J.f, q = J.el.querySelector('[data-k="u"]'), now = performance.now();
    q = q || { set textContent(v) { F.uText = v; } };
    if (p <= 0.002) { q.textContent = F.uText = 'על המסלול ב' + F.fromN; return; }
    if (p >= 1) { q.textContent = F.uText = 'על הקרקע ב' + F.toN; return; }
    if (!ready() || (!force && now - (F.uAt || 0) < 350)) { if (!ready()) q.textContent = ''; return; }
    F.uAt = now;
    try {
      var pt = J.map.project([pos.lo, pos.la]);
      if (pt.x < 0 || pt.y < 0 || pt.x > innerWidth || pt.y > innerHeight) return;
      var wet = J.water.length ? J.map.queryRenderedFeatures(pt, { layers: J.water }).length > 0 : false;
      F.under = wet ? 'ים' : 'יבשה';
      var box = [[pt.x - 110, pt.y - 110], [pt.x + 110, pt.y + 110]], best = null, bd = 1e9;
      (J.places.length ? J.map.queryRenderedFeatures(box, { layers: J.places }) : []).forEach(function (f) {
        var pr = f.properties || {}, n = pr['name:he'] || pr.name_he || pr['name:latin'] || pr.name_en || pr.name; if (!n || f.geometry.type !== 'Point') return;
        var s = J.map.project(f.geometry.coordinates), dd = Math.hypot(s.x - pt.x, s.y - pt.y); if (dd < bd) { bd = dd; best = n; }
      });
      if (best) F.nearN = best;
      q.textContent = F.uText = 'מתחתיכם: ' + F.under + (F.nearN ? ', ליד ' + F.nearN : '');
    } catch (e) {}
  }
  // the window: the sky by the height of the sun over the plane, sea or land below, clouds going by
  var SKY = [[-18, '#030714', '#0A1430'], [-8, '#0A1433', '#1C2A5A'], [-3, '#25306A', '#9A5A7E'], [1, '#4A5FA0', '#F3955A'], [6, '#4C86C6', '#F7D29A'], [15, '#2F7FD0', '#A9D9F5'], [60, '#2568C2', '#8FCDF2']];
  function mix(a, b, f) { var x = parseInt(a.slice(1), 16), y = parseInt(b.slice(1), 16), r = function (s) { return Math.round(((x >> s) & 255) * (1 - f) + ((y >> s) & 255) * f); }; return 'rgb(' + r(16) + ',' + r(8) + ',' + r(0) + ')'; }
  function skyOf(alt) {
    var i = 0; while (i < SKY.length - 2 && alt > SKY[i + 1][0]) i++;
    var a = SKY[i], b = SKY[i + 1], f = Math.max(0, Math.min(1, (alt - a[0]) / (b[0] - a[0])));
    return { s1: mix(a[1], b[1], f), s2: mix(a[2], b[2], f), night: Math.max(0, Math.min(1, (-alt - 2) / 8)) };
  }
  function win(alt, below) {
    var w = J.el.querySelector('.jy-win'); if (!w) return;
    var i = 0; while (i < SKY.length - 2 && alt > SKY[i + 1][0]) i++;
    var a = SKY[i], b = SKY[i + 1], f = Math.max(0, Math.min(1, (alt - a[0]) / (b[0] - a[0])));
    var night = Math.max(0, Math.min(1, (-alt - 2) / 8)), dark = 1 - night * 0.75;
    w.style.setProperty('--s1', mix(a[1], b[1], f)); w.style.setProperty('--s2', mix(a[2], b[2], f));
    w.style.setProperty('--night', night.toFixed(2)); w.style.setProperty('--co', (0.92 - night * 0.7).toFixed(2));
    w.style.setProperty('--so', alt > -3 ? '1' : '0'); w.style.setProperty('--sy', Math.max(12, Math.min(66, 66 - alt * 1.4)) + '%');
    w.style.setProperty('--sc', alt < 6 ? '#FF9F43' : '#FFD45A'); w.style.setProperty('--sg', alt < 6 ? '#FF8A3D88' : '#FFE28A88');
    var g = below === 'land' ? [126, 154, 90] : [42, 120, 168];
    w.style.setProperty('--g', 'rgb(' + g.map(function (c) { return Math.round(c * dark); }).join(',') + ')');
  }
  function land() {
    var d = J.data, sheet = J.el.querySelector('.jy-sheet'), rt = !!(J.f && J.f.rt), ap = airOf(rt, true), c = ap && ap.src ? ap : J.city, home = rt ? { lo: TLV.lo, la: TLV.la } : { lo: d.hotel.lo, la: d.hotel.la };
    syncPad();
    if (ready()) { J.map.flyTo({ center: [home.lo, home.la], zoom: 12.6, pitch: 50, bearing: -18, duration: REDUCE ? 0 : 4200, essential: true }); later(function () { ['jy-night', 'jy-route', 'jy-done', 'jy-plane'].forEach(function (id) { setData(id, EMPTY); }); clearMarkers(); }, REDUCE ? 0 : 1800); }
    sheet.innerHTML = '<div class="jy-land"><div class="im" data-city role="img" aria-label="' + esc(rt ? 'נתב״ג' : d.dest.n) + '"' + (c ? ' style="background-image:url(\'' + esc(c.src) + '\')"' : '') + '></div>'
      + '<div class="in"><h2>' + (rt ? 'ברוכים השבים הביתה 🏠' : 'נחתתם ב' + esc(d.dest.n) + ' 🎉') + '</h2>' + (!rt && d.days.length ? '<button class="jy-go" data-a="d0">ממשיכים ל' + esc(d.days[0].label || 'יום 1') + ' ›</button>' : '') + (!rt && hasRet(d) ? '<button class="jy-go" style="background:#1B4F8F;color:#fff" data-a="ret">✈️ טיסת החזור' + (d.flight.ret.no ? ' · ' + esc(d.flight.ret.no) : '') + '</button>' : '')
      + '<button class="jy-go" style="background:#FFB23F;color:#14202A" data-a="rec">🎬 סרטון של כל הטיול לשיתוף</button>'
      + '<button class="jy-go" style="background:#E6EDF8;color:#1B4F8F" data-a="again">לראות את הטיסה שוב</button>'
      + '<p class="cr" data-cityc>' + (c && c.license ? creditIn(c) : '') + '</p></div></div>';
    sheet.querySelector('[data-a="again"]').onclick = function () { go(rt ? 'ret' : 'flight', true); };
    var rb = sheet.querySelector('[data-a="ret"]'); if (rb) rb.onclick = function () { go('ret', true); };
    sheet.querySelector('[data-a="rec"]').onclick = record;
    var d0 = sheet.querySelector('[data-a="d0"]'); if (d0) d0.onclick = function () { go(0); later(function () { tour(); }, REDUCE ? 200 : 1500); };
  }
  function creditIn(ph) { return 'צילום: ' + esc(ph.by || 'ויקישיתוף') + ', רישיון ' + esc(ph.license) + ', <a href="' + esc(ph.file || ph.page) + '" target="_blank" rel="noopener">מקור</a>'; }
  function credit(ph) { return '<p class="cr">' + creditIn(ph) + '</p>'; }

  /* ---------- the days ---------- */
  function key(s) { return (+s.la).toFixed(4) + ',' + (+s.lo).toFixed(4); }
  function loadPhotos() {
    var d = J.data, all = [], seen = {}, me = J;
    d.days.forEach(function (x) { x.stops.forEach(function (s) { var k = key(s); if (!seen[k]) { seen[k] = 1; all.push(s); } }); });
    var batches = []; for (var i = 0; i < all.length; i += 12) batches.push(all.slice(i, i + 12));
    if (!batches.length) batches.push([]);
    batches.forEach(function (b, bi) {
      var q = b.map(function (s) { return (+s.la).toFixed(5) + ',' + (+s.lo).toFixed(5) + ',' + String(s.n).replace(/[|,]/g, ' ').slice(0, 50); }).join('|');
      var url = '/api/photos?p=' + encodeURIComponent(q) + (bi === 0 ? '&city=' + encodeURIComponent(d.dest.n) + (d.flight && d.dest.code ? '&air=TLV,' + encodeURIComponent(d.dest.code.toUpperCase()) : '') : '');
      fetch(url).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
        if (!j || me !== J) return;
        (j.photos || []).forEach(function (ph, k) { if (ph && b[k]) J.photos[key(b[k])] = ph; });
        if (j.city) J.city = j.city;
        if (j.air) J.air = Object.assign(J.air || {}, j.air);
        refreshPhotos(); if (J.f && J.f.p <= 0 && (J.mode === 'flight' || J.mode === 'ret')) airPhoto();
      }).catch(function () {});
    });
  }
  function refreshPhotos() {
    if (!J) return;
    J.el.querySelectorAll('[data-ph]').forEach(function (n) {
      var ph = J.photos[n.dataset.ph]; if (!ph || n.dataset.done) return; n.dataset.done = '1';
      if (n.classList.contains('jy-pin')) { n.style.backgroundImage = 'url("' + ph.src + '")'; n.classList.add('has'); if (n.firstChild && n.firstChild.nodeType === 3) n.firstChild.textContent = ''; }
      else { var im = new Image(); im.alt = ''; im.loading = 'lazy'; im.src = ph.src; im.onerror = function () { im.remove(); }; n.appendChild(im); var cr = n.parentNode.querySelector('.cr'); if (cr) cr.outerHTML = credit(ph); }
    });
    if (J.city) {
      J.el.querySelectorAll('[data-city]').forEach(function (n) { if (n.tagName === 'IMG') { if (!n.src) n.src = J.city.src; } else if (!n.style.backgroundImage) n.style.backgroundImage = 'url("' + J.city.src + '")'; });
      J.el.querySelectorAll('[data-cityc]').forEach(function (n) { if (!n.innerHTML) n.innerHTML = creditIn(J.city); });
    }
  }
  // a gentle curve from one stop to the next, so the way reads as a journey and not as a ruler line
  function curve(a, b) {
    var out = [], dx = b.lo - a.lo, dy = b.la - a.la, cx = (a.lo + b.lo) / 2 - dy * 0.18, cy = (a.la + b.la) / 2 + dx * 0.18;
    for (var i = 0; i <= 40; i++) { var t = i / 40, u = 1 - t; out.push([u * u * a.lo + 2 * u * t * cx + t * t * b.lo, u * u * a.la + 2 * u * t * cy + t * t * b.la]); }
    return out;
  }
  function legText(a, b, car) {
    var m = km(a, b) * 1000 * 1.3;
    if (m < 150) return 'ממש ליד';
    if (!car && m < 2200) return '🚶 כ־' + Math.max(2, Math.round(m / 75)) + ' דק׳ הליכה (' + (m < 1000 ? Math.round(m / 50) * 50 + ' מ׳' : (m / 1000).toFixed(1) + ' ק״מ') + ')';
    return (car ? '🚗' : '🚌') + ' כ־' + Math.max(5, Math.round(m / 1000 / (car ? 30 : 18) * 60 + (car ? 5 : 8))) + ' דק׳ ' + (car ? 'נסיעה' : 'בתחבורה') + ' (' + (m / 1000).toFixed(1) + ' ק״מ)';
  }
  function gmap(s) { return 'https://www.google.com/maps/dir/?api=1&hl=iw&destination=' + s.la + ',' + s.lo + '&travelmode=' + (J.data.car ? 'driving' : 'walking'); }
  function clearDay() { if (!J) return; clearMarkers(); if (ready()) { ['jy-route', 'jy-done', 'jy-plane', 'jy-day', 'jy-dayd', 'jy-night'].forEach(function (id) { setData(id, EMPTY); }); } J.f = null; J.dayRun = null; }

  function day(i) {
    var d = J.data, x = d.days[i], H = { n: d.hotel.n, la: d.hotel.la, lo: d.hotel.lo, hotel: true };
    var stops = [H].concat(x.stops), sheet = J.el.querySelector('.jy-sheet');
    var R = J.dayRun = { i: i, stops: stops, k: 0, on: false, segs: [] };
    for (var k = 0; k + 1 < stops.length; k++) R.segs.push(curve(stops[k], stops[k + 1]));
    var cards = stops.map(function (s, k) {
      var ph = s.hotel ? null : J.photos[key(s)];
      return '<article class="jy-pc" data-k="' + k + '" tabindex="0" aria-label="' + esc((s.hotel ? 'יציאה מ' : 'עצירה ' + k + ': ') + s.n) + '">'
        + '<div class="jy-ph" ' + (s.hotel ? '' : 'data-ph="' + key(s) + '"') + '>' + (s.hotel ? '<img alt="" data-city' + (J.city ? ' src="' + esc(J.city.src) + '"' : '') + ' onerror="this.remove()">' : '📍') + '<span class="stamp">' + (s.hotel ? '🏨' : k) + '</span></div>'
        + '<div class="bd">' + (s.t ? '<span class="tm">' + esc(s.t) + '</span>' : '') + '<h3>' + esc(s.hotel ? 'יוצאים מ' + s.n : s.n) + '</h3>'
        + (s.rec ? '<p>' + esc(s.rec) + '</p>' : '') + (s.note ? '<p>' + esc(s.note) + '</p>' : '')
        + (k > 0 ? '<p class="leg">' + legText(stops[k - 1], s, d.car) + (k === 1 ? ' מהמלון' : ' מהעצירה הקודמת') + '</p>' : '<p>' + (x.stops.length ? x.stops.length + ' עצירות היום' : 'יום חופשי, בלי עצירות על המפה') + '</p>')
        + (s.hotel ? '' : '<div class="jy-row"><a href="' + gmap(s) + '" target="_blank" rel="noopener">ניווט</a></div>')
        + (s.hotel ? '<p class="cr" data-cityc>' + (J.city ? creditIn(J.city) : '') + '</p>' : ph ? credit(ph) : '<p class="cr"></p>')
        + '</div></article>';
    }).join('');
    sheet.innerHTML = '<div class="jy-bar"><span class="lbl">' + esc(x.label || 'יום ' + (i + 1)) + '</span>'
      + (x.stops.length ? '<button class="ghost" data-a="tour">▶ סיור ביום</button>' : '') + '<button class="ghost" data-a="rec" aria-label="סרטון של כל הטיול לשיתוף">🎬 סרטון</button></div>'
      + '<div class="jy-cards">' + cards + '</div>';
    sheet.querySelector('.jy-cards').addEventListener('click', function (e) { if (e.target.closest('a')) return; var c = e.target.closest('.jy-pc'); if (c) { pauseTour(); focusStop(+c.dataset.k, true); } });
    sheet.querySelector('.jy-cards').addEventListener('keydown', function (e) { var c = e.target.closest('.jy-pc'); if (c && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); pauseTour(); focusStop(+c.dataset.k, true); } });
    var tb = sheet.querySelector('[data-a="tour"]'); if (tb) tb.onclick = function () { R.on ? pauseTour() : tour(); };
    sheet.querySelector('[data-a="rec"]').onclick = record;
    if (ready()) {
      setData('jy-day', line([].concat.apply([], R.segs)));
      setData('jy-dayd', EMPTY);
      stops.forEach(function (s, k) {
        var m = document.createElement('div'); m.className = 'jy-pin' + (s.hotel ? ' h' : ''); m.setAttribute('role', 'button'); m.setAttribute('aria-label', s.n); m.tabIndex = 0;
        if (s.hotel) m.textContent = '🏨'; else { m.dataset.ph = key(s); m.textContent = String(k); var bdg = document.createElement('b'); bdg.textContent = String(k); m.appendChild(bdg); }
        m.onclick = function () { pauseTour(); focusStop(k, true); };
        m.dataset.k = k; marker(m, [s.lo, s.la]);
      });
      overview();
    }
    refreshPhotos(); highlight(0);
  }
  function overview() {
    var R = J.dayRun; if (!R || !ready()) return;
    var b = new J.ml.LngLatBounds(); R.stops.forEach(function (s) { b.extend([s.lo, s.la]); });
    syncPad(); J.map.fitBounds(b, { padding: 44, maxZoom: 15, pitch: 40, bearing: -12, duration: REDUCE ? 0 : 2200 });
  }
  function highlight(k) {
    var R = J.dayRun; if (!R) return; R.k = k;
    J.el.querySelectorAll('.jy-pc').forEach(function (c) { c.setAttribute('aria-current', +c.dataset.k === k ? 'true' : 'false'); });
    J.el.querySelectorAll('.jy-pin').forEach(function (p) { p.classList.toggle('on', +p.dataset.k === k); });
    var c = J.el.querySelector('.jy-pc[data-k="' + k + '"]'), box = J.el.querySelector('.jy-cards');
    if (c && box) box.scrollTo({ left: c.offsetLeft - (box.clientWidth - c.clientWidth) / 2, behavior: REDUCE ? 'auto' : 'smooth' });
  }
  function drawn(upto, part) { // the line drawn so far: whole segments before, part of the current one
    var R = J.dayRun, c = [].concat.apply([], R.segs.slice(0, upto));
    if (part > 0 && R.segs[upto]) { var s = R.segs[upto], n = Math.max(1, Math.round(part * (s.length - 1))); c = c.concat(s.slice(0, n + 1)); }
    return c;
  }
  function focusStop(k, fly) {
    var R = J.dayRun; if (!R) return; highlight(k);
    if (ready()) {
      setData('jy-dayd', line(drawn(k, 0).length > 1 ? drawn(k, 0) : [[R.stops[0].lo, R.stops[0].la], [R.stops[0].lo, R.stops[0].la]]));
      if (fly) { var s = R.stops[k]; J.map.flyTo({ center: [s.lo, s.la], zoom: 15.6, pitch: 55, bearing: J.map.getBearing() - 20, duration: REDUCE ? 0 : 1800, essential: true }); }
    }
  }
  // the tour: the line goes from stop to stop with the camera behind it, and each postcard comes up in turn
  function tour() {
    var R = J.dayRun; if (!R || R.stops.length < 2) return;
    if (R.k >= R.stops.length - 1) R.k = 0;
    R.on = true; tourBtn(true);
    var next = function () {
      if (!J || J.dayRun !== R || !R.on) return;
      if (R.k >= R.stops.length - 1) { R.on = false; tourBtn(false); later(overview, 600); return; }
      var from = R.k, seg = R.segs[from], t0 = performance.now(), ms = REDUCE ? 1 : SEG_MS;
      if (ready() && !REDUCE) J.map.easeTo({ center: seg[0], zoom: 15, pitch: 55, duration: 700 });
      later(function () {
        var t1 = performance.now();
        var step = function (now) {
          if (!J || J.dayRun !== R || !R.on) return;
          var f = Math.min(1, (now - t1) / ms), e = f < 0.5 ? 2 * f * f : 1 - Math.pow(-2 * f + 2, 2) / 2;
          if (ready()) {
            var c = drawn(from, e); setData('jy-dayd', line(c));
            if (!REDUCE) J.map.jumpTo({ center: c[c.length - 1], bearing: J.map.getBearing() + 0.05 });
          }
          if (f < 1) { J.raf = requestAnimationFrame(step); return; }
          highlight(from + 1);
          if (ready() && !REDUCE) { var s = R.stops[from + 1]; J.map.easeTo({ center: [s.lo, s.la], zoom: 16, pitch: 58, duration: 900 }); }
          later(next, STAY_MS);
        };
        J.raf = requestAnimationFrame(step);
      }, ready() && !REDUCE ? 750 : 0);
      void t0;
    };
    focusStop(R.k, false); next();
  }
  function pauseTour() { var R = J && J.dayRun; if (!R) return; R.on = false; cancelAnimationFrame(J.raf); J.timers.forEach(clearTimeout); J.timers = []; tourBtn(false); }
  function tourBtn(on) { var b = J.el.querySelector('[data-a="tour"]'); if (b) b.textContent = on ? '❚❚ עצירה' : '▶ סיור ביום'; }

  /* ---------- the whole trip as a video to share ---------- */
  // Scenes, drawn into a portrait frame and recorded in the browser (MediaRecorder): Ben Gurion, the flight on the
  // globe, the airport at the destination, every day with its route drawn and a postcard of each place, the flight
  // home and Ben Gurion again. While the map moves to a new place the recording pauses until it has loaded.
  // MP4 where the browser can, else WebM. Photos: free licences only, each shown with its credit.
  var V = { W: 720, H: 1280, K: 720 / 405 };
  var FONT = 'Rubik, Assistant, "Arial Hebrew", sans-serif';
  function rr(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
  var PLANE_PATH = 'M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5Z';
  function vidType() {
    if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) return '';
    return ['video/mp4;codecs=avc1.42E01E', 'video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].filter(function (t) { try { return MediaRecorder.isTypeSupported(t); } catch (e) { return false; } })[0] || '';
  }
  // a photo through our own address, so drawing it keeps the video exportable
  function pic(ph) {
    return new Promise(function (ok) {
      if (!ph || !ph.src) return ok(null);
      var im = new Image(), t = setTimeout(function () { ok(null); }, 9000); im.crossOrigin = 'anonymous';
      im.onload = function () { clearTimeout(t); ok(im); }; im.onerror = function () { clearTimeout(t); ok(null); };
      im.src = '/api/img?u=' + encodeURIComponent(ph.src);
    });
  }
  function wrap(g, text, maxW, lines) {
    var words = String(text || '').split(/\s+/), out = [], cur = '';
    words.forEach(function (w) { var t = cur ? cur + ' ' + w : w; if (g.measureText(t).width > maxW && cur) { out.push(cur); cur = w; } else cur = t; });
    if (cur) out.push(cur);
    if (out.length > lines) { out = out.slice(0, lines); out[lines - 1] = out[lines - 1].replace(/\s*\S*$/, '') + '…'; }
    return out;
  }
  function cover(g, im, x, y, w, h, zoom) {
    var s = Math.max(w / im.width, h / im.height) * (zoom || 1), dw = im.width * s, dh = im.height * s;
    g.drawImage(im, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  }
  function makeFlight(A, B, date, dep, depTz, mins, cA, cB, tz, fl) {
    var r = routeOf(A, B, fl), dist = r.km, pts = r.pts;
    return { hub: r.hub, A: A, B: B, dist: dist, mins: +mins > 20 ? +mins : Math.round(dist / 800 * 60 + 30), dep: ilInstant(date, dep || '10:00', depTz), tz: tz, guess: !dep, line: lineOf(pts), pts: pts, p: 0, playing: false, follow: true, nightAt: -1, under: '', nearN: '', cA: cA, cB: cB };
  }

  function record() {
    if (!J) return;
    var type = vidType(), sheet = J.el.querySelector('.jy-sheet');
    if (!ready() || !type) { sheet.insertAdjacentHTML('afterbegin', '<p class="jy-note">' + (ready() ? 'הדפדפן הזה לא יודע להקליט סרטון. בכרום או בספארי המעודכנים זה עובד.' : 'כדי להקליט צריך שהמפה תיטען.') + '</p>'); return; }
    var from = J.mode; stop(); clearDay(); J.mode = 'film';
    var d = J.data, map = J.map, box = J.el.querySelector('.jy-map'), keep = box.style.cssText;
    J.el.classList.add('jy-recording'); markChip();
    // the map in the video's own proportions while recording
    box.style.cssText = 'position:absolute;left:0;top:0;width:405px;height:720px'; map.resize(); map.setPadding({ top: 0, bottom: 0, left: 0, right: 0 });
    var cv = document.createElement('canvas'); cv.width = V.W; cv.height = V.H;
    var g = cv.getContext('2d'), stream = cv.captureStream(30), rec, chunks = [];
    try { rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 5e6 }); } catch (e) { rec = new MediaRecorder(stream); type = rec.mimeType || 'video/webm'; }
    var R = J.rec = { r: rec, cancel: false };
    var back = function () { box.style.cssText = keep; try { map.resize(); } catch (e) {} if (J) { J.el.classList.remove('jy-recording'); J.mode = null; } };
    rec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
    rec.onstop = function () {
      stream.getTracks().forEach(function (t) { t.stop(); });
      if (!J) return; back();
      if (R.cancel) { go(from == null || from === 'film' ? (d.flight ? 'flight' : 0) : from, true); return; }
      J.filmFrom = from;
      var raw = new Blob(chunks, { type: type.split(';')[0] });
      if (!/mp4/.test(type)) { done(raw, type); return; }
      // one whole MP4 instead of pieces, so WhatsApp and the like send all of it
      say('מסיימים את הסרטון…');
      fixMp4(raw).then(function (b) { if (J) done(b, type); });
    };
    sheet.innerHTML = '<div class="jy-vid"><h2>🎬 מכינים את הסרטון של הטיול…</h2><div class="bar"><i></i></div><p class="cr" data-k="vs">אוספים את התמונות</p><button class="jy-go" style="background:#E6EDF8;color:#1B4F8F" data-a="cancel">ביטול</button></div>';
    sheet.querySelector('[data-a="cancel"]').onclick = function () { R.cancel = true; try { if (rec.state !== 'inactive') rec.stop(); else rec.onstop(); } catch (e) {} };
    var say = function (t) { var n = J && J.el.querySelector('[data-k="vs"]'); if (n) n.textContent = t; };
    var barTo = function (f) { var n = J && J.el.querySelector('.jy-vid .bar i'); if (n) n.style.width = Math.round(f * 100) + '%'; };
    film(g, rec, R, say, barTo).catch(function () { R.cancel = true; try { rec.stop(); } catch (e) {} });
  }

  async function film(g, rec, R, say, barTo) {
    var d = J.data, map = J.map, fl = d.flight, code = (d.dest.code || '').toUpperCase(), tz = tzOf(code, d.dest.lo);
    var live = function () { return J && J.rec === R && !R.cancel; };
    // everything the video shows, loaded first
    var air = J.air || {}, dayList = d.days.map(function (x, i) { return { i: i, x: x, stops: x.stops.slice(0, 5) }; }).filter(function (x) { return x.stops.length; });
    var imgs = J.vimgs = {};
    await Promise.all([['tlv', air.TLV], ['dst', air[code]], ['city', J.city]].map(function (a) { return pic(a[1]).then(function (im) { imgs[a[0]] = im; }); })
      .concat([].concat.apply([], dayList.map(function (dl) { return dl.stops.map(function (s) { var k = key(s); return pic(J.photos[k]).then(function (im) { imgs[k] = im; }); }); }))));
    if (!live()) return;
    // the scenes
    var S = [], F1 = null, F2 = null, dstName = (air[code] && air[code].title) || ('נמל התעופה של ' + d.dest.n), tlvName = (air.TLV && air.TLV.title) || 'נמל התעופה בן גוריון';
    if (fl) {
      F1 = makeFlight(TLV, { la: d.dest.la, lo: d.dest.lo }, fl.date, fl.dep, 'Asia/Jerusalem', fl.dur, 'TLV', code, tz, fl);
      S.push({ k: 'photo', ms: 2800, im: imgs.tlv, ph: air.TLV, t: 'יוצאים לדרך! ✈️', s: tlvName + ', ' + dayText(F1.dep), icon: '🧳' });
      S.push({ k: 'fly', ms: 10500, F: F1, t: 'טסים ל' + d.dest.n + '! ✈️' });
      S.push({ k: 'photo', ms: 2800, im: imgs.dst || imgs.city, ph: imgs.dst ? air[code] : J.city, t: 'נחתנו ב' + d.dest.n + '! 🎉', s: imgs.dst ? dstName : d.dest.n, icon: '🛬' });
    } else S.push({ k: 'photo', ms: 3000, im: imgs.city, ph: J.city, t: 'יוצאים לטיול ב' + d.dest.n + '! 🚗', s: d.days.length + ' ימים', icon: '🗺️' });
    dayList.forEach(function (dl) { S.push({ k: 'day', ms: 900 + dl.stops.length * 2100, dl: dl }); });
    if (fl && fl.ret) {
      F2 = makeFlight({ la: d.dest.la, lo: d.dest.lo }, TLV, fl.ret.date, fl.ret.dep || '18:00', tz || 'Asia/Jerusalem', fl.ret.dur || fl.dur, code, 'TLV', tz, fl.ret.air ? fl.ret : fl);
      S.push({ k: 'photo', ms: 2400, im: imgs.dst || imgs.city, ph: imgs.dst ? air[code] : J.city, t: 'חוזרים הביתה', s: (imgs.dst ? dstName : d.dest.n) + ', ' + dayText(F2.dep), icon: '🧳' });
      S.push({ k: 'fly', ms: 8500, F: F2, t: 'טסים הביתה ✈️' });
      S.push({ k: 'photo', ms: 3400, im: imgs.tlv, ph: air.TLV, t: 'ברוכים השבים! 🏠', s: tlvName, icon: '🏠', end: true });
    } else S.push({ k: 'photo', ms: 3200, im: imgs.city, ph: J.city, t: 'היה טיול מושלם 💛', s: d.dest.n, icon: '💛', end: true });
    var total = S.reduce(function (a, x) { return a + x.ms; }, 0), doneMs = 0;
    // Every place the map will show is loaded once before recording, so the recording never has to stop and wait.
    // (A recording that pauses comes out in pieces, and apps like WhatsApp send only the first piece.)
    say('טוענים את המפות של הטיול…');
    var maps = S.filter(function (x) { return x.k !== 'photo'; });
    for (var w = 0; w < maps.length && live(); w++) {
      await prep(maps[w], 6000);
      if (maps[w].k === 'fly') for (var q = 0; q <= 4 && live(); q++) { var pp = pathAt(maps[w].F, q / 4); J.map.jumpTo({ center: [pp.lo, pp.la], zoom: 3.4, pitch: 30 }); await idle(3000); }
      barTo((w + 1) / maps.length * 0.15);
    }
    if (!live()) return;
    say('בערך ' + Math.round(total / 1000) + ' שניות. לא לסגור את המסך.');
    // the recorder takes a moment to really start: the first frame stays until it has sent its first piece
    var started = false; rec.addEventListener('dataavailable', function () { started = true; }, { once: true });
    rec.start(250);
    await frames(4000, function () { scene(g, S[0], 0, 300); }, function () { return live() && !started; });
    if (!live()) return;
    for (var i = 0; i < S.length && live(); i++) {
      var sc = S[i];
      // the recording goes on while the map moves to the next place (already loaded): a short dark moment
      if (sc.k !== 'photo') { g.fillStyle = '#06131D'; g.fillRect(0, 0, V.W, V.H); await prep(sc, 900); if (!live()) return; }
      await frames(sc.ms, function (f, ms) { scene(g, sc, f, ms); barTo(0.15 + 0.85 * (doneMs + ms) / total); }, live);
      doneMs += sc.ms;
    }
    if (live()) { try { rec.stop(); } catch (e) {} }
  }
  function frames(ms, fn, live) {
    return new Promise(function (ok) {
      var t0 = 0, step = function (now) { if (!live()) return ok(); if (!t0) t0 = now; var e = now - t0; fn(Math.min(1, e / ms), Math.min(e, ms)); if (e >= ms) return ok(); J.raf = requestAnimationFrame(step); };
      J.raf = requestAnimationFrame(step);
    });
  }
  function idle(max) { return new Promise(function (ok) { var t = setTimeout(ok, max); J.map.once('idle', function () { clearTimeout(t); setTimeout(ok, 120); }); J.map.triggerRepaint(); }); }
  async function prep(sc, wait) {
    var map = J.map; ['jy-night', 'jy-route', 'jy-done', 'jy-plane', 'jy-day', 'jy-dayd'].forEach(function (id) { setData(id, EMPTY); });
    if (sc.k === 'fly') {
      var F = J.f = sc.F; F.p = 0; F.playing = false; F.follow = true; F.nightAt = -1;
      setData('jy-route', line(F.line));
      var b = new J.ml.LngLatBounds(); F.line.forEach(function (c) { b.extend(c); });
      map.fitBounds(b, { padding: { top: 120, bottom: 200, left: 30, right: 30 }, maxZoom: 5, duration: 0, pitch: 0, bearing: 0 });
      at(0, true); sc.eased = false;
    } else {
      var dl = sc.dl, H = { n: J.data.hotel.n, la: J.data.hotel.la, lo: J.data.hotel.lo, hotel: true }, st = [H].concat(dl.stops), segs = [];
      for (var k = 0; k + 1 < st.length; k++) segs.push(curve(st[k], st[k + 1]));
      sc.st = st; sc.segs = segs;
      setData('jy-day', line([].concat.apply([], segs)));
      var bb = new J.ml.LngLatBounds(); st.forEach(function (x) { bb.extend([x.lo, x.la]); });
      map.fitBounds(bb, { padding: { top: 120, bottom: 230, left: 40, right: 40 }, maxZoom: 15, duration: 0, pitch: 40, bearing: -12 });
    }
    await idle(wait || 5000);
  }
  function scene(g, sc, f, ms) {
    var W = V.W, H = V.H;
    g.save(); g.direction = 'rtl'; g.textBaseline = 'alphabetic';
    if (sc.k === 'photo') photoScene(g, sc, f);
    else if (sc.k === 'fly') {
      var F = sc.F, intro = 0.12;
      if (!sc.eased && f > 0.03) { sc.eased = true; J.map.easeTo({ center: [F.A.lo, F.A.la], zoom: 3.4, pitch: 30, duration: sc.ms * (intro - 0.03) }); }
      var p = Math.max(0, (f - intro) / (1 - intro));
      if (f >= intro) { F.playing = true; at(Math.min(1, p)); }
      paintFlight(g, F, Math.min(1, p), sc.t);
    } else dayScene(g, sc, ms);
    // a short fade in at the start of each scene
    if (ms < 260) { g.fillStyle = 'rgba(6,19,29,' + (1 - ms / 260).toFixed(2) + ')'; g.fillRect(0, 0, W, H); }
    g.restore();
  }
  function mapImage(g) {
    var mc = J.map.getCanvas(), W = V.W, H = V.H;
    g.fillStyle = '#06131D'; g.fillRect(0, 0, W, H);
    if (mc.width) try { g.drawImage(mc, 0, 0, W, H); } catch (e) {}
    return W / (mc.clientWidth || 405);
  }
  function credLine(ph) { return ph ? 'צילום: ' + (ph.by || 'ויקישיתוף') + ', ' + ph.license : ''; }
  function photoScene(g, sc, f) {
    var W = V.W, H = V.H;
    if (sc.im) cover(g, sc.im, 0, 0, W, H, 1 + 0.08 * f);
    else { var gr = g.createLinearGradient(0, 0, W, H); gr.addColorStop(0, '#0F2A4D'); gr.addColorStop(1, '#1B4F8F'); g.fillStyle = gr; g.fillRect(0, 0, W, H); g.font = '200px ' + FONT; g.textAlign = 'center'; g.fillText(sc.icon || '✈️', W / 2, H * 0.45); }
    var sh = g.createLinearGradient(0, H * 0.5, 0, H); sh.addColorStop(0, 'rgba(6,19,29,0)'); sh.addColorStop(1, 'rgba(6,19,29,.92)'); g.fillStyle = sh; g.fillRect(0, H * 0.5, W, H * 0.5);
    var up = Math.min(1, f * 4), y = H - 190 + (1 - up) * 40;
    g.globalAlpha = up; g.textAlign = 'right'; g.fillStyle = '#fff'; g.font = '800 64px ' + FONT;
    wrap(g, sc.t, W - 88, 2).forEach(function (l, i, a) { g.fillText(l, W - 44, y - (a.length - 1 - i) * 72); });
    g.font = '600 32px ' + FONT; g.fillStyle = '#D3DFF0'; g.fillText(wrap(g, sc.s, W - 88, 1)[0] || '', W - 44, y + 52);
    g.globalAlpha = 1;
    if (sc.im && sc.ph) { g.font = '500 19px ' + FONT; g.fillStyle = 'rgba(255,255,255,.75)'; g.fillText(wrap(g, credLine(sc.ph), W - 88, 1)[0], W - 44, H - 40); }
    if (sc.end) { g.textAlign = 'left'; g.font = '800 30px ' + FONT; g.fillStyle = '#FFB23F'; g.fillText('HaniaGo', 44, H - 40); }
    g.textAlign = 'left'; g.font = '800 28px ' + FONT; g.fillStyle = '#FFB23F'; if (!sc.end) g.fillText('HaniaGo', 44, 70);
  }
  function badge(g, x, y, txt, bg, fg, size) {
    g.font = '800 ' + (size || 24) + 'px ' + FONT; var w = g.measureText(txt).width + 22, h = (size || 24) + 12;
    g.fillStyle = bg; rr(g, x - w / 2, y - h / 2, w, h, 9); g.fill(); g.fillStyle = fg; g.textAlign = 'center'; g.fillText(txt, x, y + (size || 24) * 0.36);
  }
  function paintFlight(g, F, p, title) {
    var W = V.W, H = V.H, d = J.data, k = mapImage(g);
    [[F.A, F.cA], [F.B, F.cB]].concat(F.hub ? [[F.hub, F.hub.code]] : []).forEach(function (a) { var q = J.map.project([a[0].lo, a[0].la]); badge(g, q.x * k, q.y * k - 30, a[1] || d.dest.n, '#FFB23F', '#14202A', 26); });
    var top = g.createLinearGradient(0, 0, 0, 260); top.addColorStop(0, 'rgba(6,19,29,.88)'); top.addColorStop(1, 'rgba(6,19,29,0)'); g.fillStyle = top; g.fillRect(0, 0, W, 260);
    g.textAlign = 'right'; g.fillStyle = '#fff'; g.font = '800 58px ' + FONT; g.fillText(title, W - 44, 104);
    g.font = '600 30px ' + FONT; g.fillStyle = '#D3DFF0'; g.fillText(dayText(F.dep) + ', ' + num(F.dist) + ' ק״מ, ' + dur(F.mins), W - 44, 152);
    g.textAlign = 'left'; g.font = '800 28px ' + FONT; g.fillStyle = '#FFB23F'; g.fillText('HaniaGo', 44, 100);
    var y0 = H - 330, x0 = 32, pw = W - 64;
    g.save(); g.shadowColor = 'rgba(0,0,0,.4)'; g.shadowBlur = 24; g.fillStyle = '#FFFDF7'; rr(g, x0, y0, pw, 290, 26); g.fill(); g.restore();
    var t = new Date(F.dep.getTime() + p * F.mins * 6e4), alt = sunAlt(F.pos || F.A, t), sk = skyOf(alt), wx = x0 + 28, wy = y0 + 28, ww = 132, wh = 172;
    g.save(); rr(g, wx, wy, ww, wh, 60); g.clip();
    var sg = g.createLinearGradient(0, wy, 0, wy + wh); sg.addColorStop(0, sk.s1); sg.addColorStop(1, sk.s2); g.fillStyle = sg; g.fillRect(wx, wy, ww, wh);
    if (alt > -3) { g.fillStyle = alt < 6 ? '#FFB35A' : '#FFE07A'; g.beginPath(); g.arc(wx + ww * 0.6, wy + wh * Math.max(0.15, Math.min(0.62, 0.62 - alt * 0.014)), 15, 0, 7); g.fill(); }
    g.fillStyle = 'rgba(255,255,255,' + (0.9 - sk.night * 0.7).toFixed(2) + ')';
    var drift = (performance.now() / 22) % (ww + 80);
    [[0.58, 60, 16], [0.68, 40, 12]].forEach(function (c, i) { rr(g, wx + ww + 20 - ((drift + i * 70) % (ww + 80)), wy + wh * c[0], c[1], c[2], 8); g.fill(); });
    var gc = F.under === 'יבשה' ? [126, 154, 90] : [42, 120, 168], dk = 1 - sk.night * 0.75;
    g.fillStyle = 'rgb(' + gc.map(function (c) { return Math.round(c * dk); }).join(',') + ')'; g.fillRect(wx, wy + wh * 0.72, ww, wh * 0.28);
    g.restore(); g.lineWidth = 9; g.strokeStyle = '#E8EEF0'; rr(g, wx, wy, ww, wh, 60); g.stroke();
    var rx = x0 + pw - 30;
    g.textAlign = 'right'; g.fillStyle = '#1B4F8F'; g.font = '800 50px ' + FONT; g.fillText('בישראל ' + clock('Asia/Jerusalem', t), rx, y0 + 76);
    g.fillStyle = '#5A6A80'; g.font = '600 28px ' + FONT;
    if (F.tz && F.tz !== 'Asia/Jerusalem') g.fillText('ב' + d.dest.n + ' ' + clock(F.tz, t), rx, y0 + 118);
    g.fillStyle = '#0E1E33'; g.font = '700 28px ' + FONT;
    g.fillText(p <= 0 ? 'לפני ההמראה' : p >= 1 ? 'נוחתים!' : 'עוד ' + dur(F.mins * (1 - p)) + ', ' + num(F.dist * p) + ' ק״מ', rx, y0 + 162);
    g.fillStyle = '#5A6A80'; g.font = '500 25px ' + FONT;
    var u = (F.uText || '').replace('מתחתיכם', 'מתחתינו'); if (u && p > 0 && p < 1) g.fillText(u.length > 34 ? u.slice(0, 33) + '…' : u, rx, y0 + 198);
    var bx1 = x0 + pw - 30, bx0 = x0 + 30, by = y0 + 250, px = bx1 - (bx1 - bx0) * p;
    g.lineCap = 'round'; g.lineWidth = 6; g.strokeStyle = '#D9E3E5'; g.beginPath(); g.moveTo(bx0, by); g.lineTo(bx1, by); g.stroke();
    g.strokeStyle = '#FFB23F'; g.beginPath(); g.moveTo(bx1, by); g.lineTo(px, by); g.stroke();
    g.save(); g.translate(px, by); g.rotate(-Math.PI / 2); g.scale(1.7, 1.7); g.translate(-12, -12.5); g.fillStyle = '#1B4F8F'; g.fill(new Path2D(PLANE_PATH)); g.restore();
    g.font = '800 24px ' + FONT; g.fillStyle = '#0E1E33'; g.textAlign = 'right'; g.fillText(F.cA || '', bx1, by - 18); g.textAlign = 'left'; g.fillText(F.cB || '', bx0, by - 18);
    g.textAlign = 'center'; g.font = '500 19px ' + FONT; g.fillStyle = 'rgba(255,255,255,.85)'; g.fillText('go.hania360.com · מפה: OpenFreeMap, OpenStreetMap', W / 2, H - 12);
  }
  // a day: the route drawn stop by stop over the map, and a postcard of each place as the line reaches it
  function dayScene(g, sc, ms) {
    var W = V.W, H = V.H, st = sc.st, n = st.length - 1, intro = 900, per = 2100, draw = 800;
    var e = Math.max(0, ms - intro), cur = Math.min(n, Math.floor(e / per) + (ms >= intro ? 1 : 0)), part = ms < intro ? 0 : Math.min(1, (e - (cur - 1) * per) / draw);
    // the line so far
    var c = [].concat.apply([], sc.segs.slice(0, Math.max(0, cur - 1)));
    if (cur >= 1 && sc.segs[cur - 1]) { var sg = sc.segs[cur - 1], m = Math.max(1, Math.round(part * (sg.length - 1))); c = c.concat(sg.slice(0, m + 1)); }
    setData('jy-dayd', c.length > 1 ? line(c) : EMPTY);
    J.map.jumpTo({ bearing: -12 + ms / 1000 * 1.2 });
    var k = mapImage(g);
    // the stops
    st.forEach(function (s, i) {
      if (i > cur || (i === cur && part < 0.98 && i > 0)) return;
      var q = J.map.project([s.lo, s.la]), x = q.x * k, y = q.y * k, on = i === cur, r = on ? 40 : 26, im = i ? sc.imgs && sc.imgs[i] : null;
      g.save(); g.shadowColor = 'rgba(0,0,0,.45)'; g.shadowBlur = 10; g.fillStyle = s.hotel ? '#14202A' : '#1B4F8F'; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.restore();
      var img = i && J.vimgs ? J.vimgs[key(s)] : null;
      if (img) { g.save(); g.beginPath(); g.arc(x, y, r - 4, 0, 7); g.clip(); cover(g, img, x - r, y - r, r * 2, r * 2); g.restore(); }
      g.lineWidth = 5; g.strokeStyle = on ? '#FFB23F' : '#fff'; g.beginPath(); g.arc(x, y, r - 2, 0, 7); g.stroke();
      if (s.hotel) { g.font = (r) + 'px ' + FONT; g.textAlign = 'center'; g.fillText('🏨', x, y + r * 0.35); }
      else if (!img) { g.font = '800 ' + Math.round(r * 0.9) + 'px ' + FONT; g.fillStyle = '#fff'; g.textAlign = 'center'; g.fillText(String(i), x, y + r * 0.32); }
      else badge(g, x + r * 0.75, y - r * 0.75, String(i), '#FFB23F', '#14202A', 20);
    });
    // the title of the day
    var top = g.createLinearGradient(0, 0, 0, 230); top.addColorStop(0, 'rgba(6,19,29,.9)'); top.addColorStop(1, 'rgba(6,19,29,0)'); g.fillStyle = top; g.fillRect(0, 0, W, 230);
    var x = sc.dl.x; g.textAlign = 'right'; g.fillStyle = '#fff'; g.font = '800 60px ' + FONT; g.fillText(x.short || ('יום ' + (sc.dl.i + 1)), W - 44, 100);
    g.font = '600 30px ' + FONT; g.fillStyle = '#D3DFF0'; g.fillText((x.label || '').replace(/^יום \d+\s*·\s*/, '') + (x.label ? ', ' : '') + n + ' עצירות ב' + J.data.dest.n, W - 44, 146);
    g.textAlign = 'left'; g.font = '800 28px ' + FONT; g.fillStyle = '#FFB23F'; g.fillText('HaniaGo', 44, 96);
    // the postcard of the place just reached
    var pc = part >= 0.98 ? cur : cur - 1;
    if (pc >= 1) {
      var s = st[pc], img2 = J.vimgs ? J.vimgs[key(s)] : null, ph = J.photos[key(s)], since = pc === cur ? e - (cur - 1) * per - draw : 1e4, up = Math.min(1, since / 250);
      cur = pc;
      var cx = 32, cy = H - 360 + (1 - up) * 60, cw = W - 64, ch = 320;
      g.globalAlpha = up; g.save(); g.shadowColor = 'rgba(0,0,0,.45)'; g.shadowBlur = 26; g.fillStyle = '#FFFDF7'; rr(g, cx, cy, cw, ch, 26); g.fill(); g.restore();
      var px = cx + 22, py = cy + 22, pw = 250, ph2 = ch - 44;
      g.save(); rr(g, px, py, pw, ph2, 18); g.clip();
      if (img2) cover(g, img2, px, py, pw, ph2, 1 + since / 20000); else { var gg = g.createLinearGradient(px, py, px + pw, py + ph2); gg.addColorStop(0, '#1B4F8F'); gg.addColorStop(1, '#3BA6B5'); g.fillStyle = gg; g.fillRect(px, py, pw, ph2); g.font = '90px ' + FONT; g.textAlign = 'center'; g.fillText('📍', px + pw / 2, py + ph2 / 2 + 30); }
      g.restore();
      badge(g, px + pw - 22, py + 26, String(cur), '#FFFDF7', '#1B4F8F', 24);
      var rx = cx + cw - 26, tw = cw - pw - 70; g.textAlign = 'right';
      if (s.t) { g.font = '700 28px ' + FONT; g.fillStyle = '#1B4F8F'; g.fillText(s.t, rx, cy + 58); }
      g.font = '800 38px ' + FONT; g.fillStyle = '#0E1E33'; var nl = wrap(g, s.n, tw, 2); nl.forEach(function (l, i) { g.fillText(l, rx, cy + 104 + i * 44); });
      var yy = cy + 104 + nl.length * 44 + 6; g.font = '500 24px ' + FONT; g.fillStyle = '#36525B';
      if (s.rec) { wrap(g, s.rec, tw, 2).forEach(function (l, i) { g.fillText(l, rx, yy + i * 30); }); yy += 66; }
      g.fillStyle = '#6A4A00'; g.font = '600 22px ' + FONT; g.fillText(wrap(g, legText(st[cur - 1], s, J.data.car).replace(/^\S+\s/, ''), tw, 1)[0] || '', rx, Math.min(yy, cy + ch - 46));
      if (img2 && ph) { g.font = '500 16px ' + FONT; g.fillStyle = '#6B8189'; g.fillText(wrap(g, credLine(ph), tw, 1)[0], rx, cy + ch - 18); }
      g.globalAlpha = 1;
    }
    g.textAlign = 'center'; g.font = '500 19px ' + FONT; g.fillStyle = 'rgba(255,255,255,.85)'; g.fillText('go.hania360.com · מפה: OpenFreeMap, OpenStreetMap', W / 2, H - 12);
  }
  var FIX = null;
  function fixMp4(blob) {
    if (!FIX) FIX = new Promise(function (ok) { if (window.Mp4Fix) return ok(); var sc = document.createElement('script'); sc.src = '/mp4fix.js?v=1'; sc.onload = ok; sc.onerror = function () { FIX = null; ok(); }; document.head.appendChild(sc); });
    return FIX.then(function () { return blob.arrayBuffer(); }).then(function (ab) { var o = window.Mp4Fix && window.Mp4Fix.defrag(ab); return o ? new Blob([o], { type: 'video/mp4' }) : blob; }).catch(function () { return blob; });
  }
  function done(blob, type) {
    var mp4 = /mp4/.test(type), name = 'HaniaGo-הטיול-ל' + J.data.dest.n + (mp4 ? '.mp4' : '.webm'), url = URL.createObjectURL(blob), file = null;
    try { file = new File([blob], name, { type: blob.type }); } catch (e) {}
    var share = !!(file && navigator.canShare && navigator.canShare({ files: [file] }));
    J.urls = (J.urls || []).concat(url);
    var sheet = J.el.querySelector('.jy-sheet');
    sheet.innerHTML = '<div class="jy-vid"><h2>הסרטון של הטיול מוכן 🎬</h2><video src="' + url + '" controls playsinline muted autoplay loop></video>'
      + '<div class="two">' + (share ? '<button class="jy-go" data-a="share">שיתוף</button>' : '') + '<a class="jy-go" ' + (share ? 'style="background:#E6EDF8;color:#1B4F8F" ' : '') + 'href="' + url + '" download="' + esc(name) + '">שמירה במכשיר</a>' + (share ? '' : '<button class="jy-go" style="background:#E6EDF8;color:#1B4F8F" data-a="back">חזרה</button>') + '</div>'
      + (share ? '<button class="jy-go" style="background:#E6EDF8;color:#1B4F8F" data-a="back">חזרה</button>' : '')
      + '<p class="cr">' + (mp4 ? '' : 'הסרטון בפורמט WebM. בוואטסאפ באייפון עדיף לשמור ולשלוח מהגלריה, או להקליט שוב מספארי. ') + 'הסרטון נשמר רק אצלכם, הוא לא עולה לשום שרת.</p></div>';
    var sb = sheet.querySelector('[data-a="share"]');
    if (sb) sb.onclick = function () { navigator.share({ files: [file], title: 'הטיול שלנו ל' + J.data.dest.n, text: 'הטיול שלנו ל' + J.data.dest.n + ' ✈️' }).catch(function () {}); };
    var to = J.filmFrom == null || J.filmFrom === 'film' ? (J.data.flight ? 'flight' : 0) : J.filmFrom;
    sheet.querySelectorAll('[data-a="back"]').forEach(function (b) { b.onclick = function () { go(to, true); }; });
  }

  window.HaniaJourney = { open: open, close: close, _t: { routeOf: routeOf, wayAround: wayAround, closedAt: closedAt, legWay: legWay, along: along, km: km, bearing: bearing, subsolar: subsolar, sunAlt: sunAlt, nightPoly: nightPoly, ilInstant: ilInstant, tzOff: tzOff, legText: legText, lineOf: lineOf } };
})();
