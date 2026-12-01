/* HaniaGo: the "where to stay" map. The best area as a circle, walking lines with minutes to what the family asked for,
   the hotels numbered as in the list. MapLibre (vendored) on OpenFreeMap, Hebrew labels where the map has them. */
(function () {
  'use strict';
  var STYLE = 'https://tiles.openfreemap.org/styles/liberty', LIB = '/vendor/maplibre/maplibre-gl.mjs', CSS = '/vendor/maplibre/maplibre-gl.css', RTL = '/vendor/maplibre/mapbox-gl-rtl-text.js';
  var MLP = null, rtl = false, cur = null;
  var still = function () { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } };
  function lib() { if (!MLP) MLP = import(LIB).then(function (m) { return m.default || m; }).catch(function (e) { MLP = null; throw e; }); return MLP; }
  function css() {
    if (document.getElementById('st-css')) return;
    var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = CSS; document.head.appendChild(l);
    var s = document.createElement('style'); s.id = 'st-css';
    s.textContent = [
      '.st-map{position:relative;height:320px;border-radius:12px;overflow:hidden;border:1px solid var(--line);background:#DCEBEE}',
      '.st-map .maplibregl-ctrl-attrib{font-size:10px}',
      '.st-load{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:var(--muted);font-size:14px}',
      '.st-pin{cursor:pointer;padding-bottom:4px}','.st-pin i{width:30px;height:30px;border-radius:50% 50% 50% 4px;transform:rotate(-45deg);background:var(--sea);border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.3);display:flex;align-items:center;justify-content:center}',
      '.st-pin b{transform:rotate(45deg);color:#fff;font:700 13px/1 system-ui,sans-serif}',
      '.st-pin.on i{background:var(--sun)}.st-pin.on b{color:#12303A}',
      '.st-drop i{animation:stDrop .5s cubic-bezier(.3,1.5,.6,1) both}',
      '@keyframes stDrop{from{opacity:0;translate:0 -26px}to{opacity:1;translate:0 0}}',
      '.st-dot{min-width:26px;height:26px;padding:0 3px;border-radius:13px;background:#fff;border:1px solid rgba(0,0,0,.18);box-shadow:0 1px 4px rgba(0,0,0,.2);display:flex;align-items:center;justify-content:center;font-size:14px;line-height:1}',
      '.st-dot.far{opacity:.55;transform:scale(.8)}',
      '.st-min{background:#12303A;color:#fff;border-radius:9px;padding:2px 7px;font:700 12px/1.4 system-ui,sans-serif;white-space:nowrap;box-shadow:0 1px 3px rgba(0,0,0,.3)}',
      '.st-best{width:18px;height:18px;border-radius:50%;background:var(--sun);border:3px solid #fff;box-shadow:0 0 0 0 rgba(242,176,30,.7);animation:stPulse 2s infinite}',
      '@keyframes stPulse{70%{box-shadow:0 0 0 16px rgba(242,176,30,0)}100%{box-shadow:0 0 0 0 rgba(242,176,30,0)}}',
      '@media (prefers-reduced-motion: reduce){.st-drop i,.st-best{animation:none}}'
    ].join('\n');
    document.head.appendChild(s);
  }
  function webgl() { try { var c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch (e) { return false; } }
  function circle(c, r) {
    var pts = [], dla = r / 111320, dlo = r / (111320 * Math.cos(c.la * Math.PI / 180));
    for (var i = 0; i <= 64; i++) { var a = i / 64 * 2 * Math.PI; pts.push([c.lo + dlo * Math.sin(a), c.la + dla * Math.cos(a)]); }
    return { type: 'Feature', geometry: { type: 'Polygon', coordinates: [pts] }, properties: {} };
  }
  var km = function (a, b) { var t = Math.PI / 180, x = (b.lo - a.lo) * t * Math.cos((a.la + b.la) / 2 * t), y = (b.la - a.la) * t; return Math.sqrt(x * x + y * y) * 6371; };
  function el(cls, html, title) { var d = document.createElement('div'); d.className = cls; d.innerHTML = html; if (title) { d.title = title; d.setAttribute('aria-label', title); } return d; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  // the nearest point of each group to the best spot: the walking lines
  function nearest(best, g) { var b = null; g.pts.forEach(function (p) { var d = km(best, p); if (!b || d < b.d) b = { p: p, d: d }; }); return b; }

  function draw(box, res, opt) {
    opt = opt || {};
    if (cur && cur.box === box && cur.key === opt.key) return;
    if (cur) { try { cur.map.remove(); } catch (e) {} cur = null; }
    css();
    box.innerHTML = '<div class="st-load">טוען מפה…</div>';
    if (!webgl()) { box.querySelector('.st-load').textContent = 'המכשיר הזה לא מציג מפות, אבל הרשימה למטה מלאה.'; return; }
    var best = res.best, slot = { box: box, key: opt.key, map: null };
    cur = slot;
    lib().then(function (ml) {
      if (cur !== slot || !box.isConnected) return;
      if (!rtl) { rtl = true; try { var r = ml.setRTLTextPlugin(RTL, false); if (r && r.catch) r.catch(function () {}); } catch (e) {} }
      var map = new ml.Map({ container: box, style: STYLE, center: [best.lo, best.la], zoom: 11.5, attributionControl: { compact: true }, cooperativeGestures: true, fadeDuration: 0, locale: { 'CooperativeGesturesHandler.WindowsHelpText': 'Ctrl וגלגלת להגדלת המפה', 'CooperativeGesturesHandler.MacHelpText': '⌘ וגלגלת להגדלת המפה', 'CooperativeGesturesHandler.MobileHelpText': 'שתי אצבעות להזזת המפה', 'NavigationControl.ZoomIn': 'הגדלה', 'NavigationControl.ZoomOut': 'הקטנה' } });
      slot.map = map;
      map.addControl(new ml.NavigationControl({ showCompass: false }), 'top-left');
      map.on('error', function () { if (!map.isStyleLoaded()) { var l = box.querySelector('.st-load'); if (l) l.textContent = 'המפה לא נטענה כרגע. הרשימה למטה מלאה.'; } });
      map.on('style.load', function () {
        var ld = box.querySelector('.st-load'); if (ld) ld.remove();
        map.getStyle().layers.forEach(function (l) {
          if (l.type !== 'symbol' || !l.layout || !l.layout['text-field']) return;
          var f = l.layout['text-field']; if (JSON.stringify(f).indexOf('"name') < 0) return;
          try { map.setLayoutProperty(l.id, 'text-field', ['coalesce', ['get', 'name:he'], f]); } catch (e) {}
        });
        map.addSource('st-area', { type: 'geojson', data: circle(best, best.r) });
        map.addLayer({ id: 'st-area-f', type: 'fill', source: 'st-area', paint: { 'fill-color': '#0B7A8C', 'fill-opacity': 0.14 } });
        map.addLayer({ id: 'st-area-l', type: 'line', source: 'st-area', paint: { 'line-color': '#0B7A8C', 'line-width': 2, 'line-dasharray': [2, 1.5] } });
        var lines = [], bounds = new ml.LngLatBounds([best.lo, best.la], [best.lo, best.la]);
        var c0 = circle(best, best.r).geometry.coordinates[0]; c0.forEach(function (p) { bounds.extend(p); });
        var mk = function (node, ll, anchor) { return new ml.Marker({ element: node, anchor: anchor || 'center' }).setLngLat(ll).addTo(map); };
        (res.groups || []).forEach(function (g) {
          if (!g.pts || !g.pts.length) return;
          var n = nearest(best, g);
          g.pts.forEach(function (p) { var far = km(best, p) > 3.5; mk(el('st-dot' + (far ? ' far' : ''), esc(g.icon || '📍'), p.n + ' · ' + g.label), [p.lo, p.la]); if (!far && g.mode !== 'trip') bounds.extend([p.lo, p.la]); });
          if (n && n.d < 4) {
            bounds.extend([n.p.lo, n.p.la]);
            lines.push({ type: 'Feature', geometry: { type: 'LineString', coordinates: [[best.lo, best.la], [n.p.lo, n.p.la]] }, properties: {} });
            var h = (res.here || []).filter(function (x) { return x.k === g.key; })[0];
            if (h && n.d > 0.08) mk(el('st-min', esc(g.icon || '') + ' ' + h.min + ' דק׳', 'הליכה ל' + n.p.n), [(best.lo + n.p.lo) / 2, (best.la + n.p.la) / 2]);
          }
        });
        map.addSource('st-walk', { type: 'geojson', data: { type: 'FeatureCollection', features: lines } });
        map.addLayer({ id: 'st-walk', type: 'line', source: 'st-walk', layout: { 'line-cap': 'round' }, paint: { 'line-color': '#12303A', 'line-width': 2.5, 'line-dasharray': [0.5, 1.6], 'line-opacity': 0.8 } });
        mk(el('st-best', '', 'האזור הכי נוח'), [best.lo, best.la]);
        var pins = [];
        (res.hotels || []).forEach(function (h, i) {
          var p = el('st-pin' + (still() ? '' : ' st-drop'), '<i><b>' + (i + 1) + '</b></i>', (i + 1) + '. ' + h.n);
          p.firstChild.style.animationDelay = (0.9 + i * 0.12) + 's';
          p.tabIndex = 0; p.setAttribute('role', 'button');
          var pick = function () { pins.forEach(function (q) { q.classList.remove('on'); }); p.classList.add('on'); if (opt.onPick) opt.onPick(i); };
          p.addEventListener('click', pick); p.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
          pins.push(p); mk(p, [h.lo, h.la], 'bottom'); bounds.extend([h.lo, h.la]);
        });
        slot.pins = pins;
        var fit = function () { map.fitBounds(bounds, { padding: { top: 40, bottom: 30, left: 40, right: 40 }, maxZoom: 16, duration: still() ? 0 : 1800 }); };
        if (still()) fit(); else setTimeout(fit, 250);
      });
    }, function () { var l = box.querySelector('.st-load'); if (l) l.textContent = 'המפה לא נטענה כרגע. הרשימה למטה מלאה.'; });
  }
  function mark(i) { if (cur && cur.pins) cur.pins.forEach(function (p, j) { p.classList.toggle('on', j === i); }); }
  window.HaniaStay = { draw: draw, mark: mark };
})();
