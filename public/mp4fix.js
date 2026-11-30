// Browsers record MP4 in pieces (fragmented MP4: moof + mdat, again and again). Players read it whole, but some
// apps (WhatsApp among them) send or show only the first piece. This rewrites a one-track recording as an ordinary
// MP4: one moov with the full sample tables, then all the data in one mdat. Returns null if the file is not one it
// knows, and the caller keeps the original. window.Mp4Fix.defrag(ArrayBuffer) -> Uint8Array | null
(function (root) {
  'use strict';
  function boxes(u8, start, end) {
    var out = [], dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), i = start;
    while (i + 8 <= end) {
      var size = dv.getUint32(i), type = String.fromCharCode(u8[i + 4], u8[i + 5], u8[i + 6], u8[i + 7]), hdr = 8;
      if (size === 1) { size = dv.getUint32(i + 8) * 4294967296 + dv.getUint32(i + 12); hdr = 16; } else if (size === 0) size = end - i;
      if (size < hdr || i + size > end) break;
      out.push({ type: type, start: i, end: i + size, body: i + hdr });
      i += size;
    }
    return out;
  }
  var CONT = { moov: 1, trak: 1, mdia: 1, minf: 1, stbl: 1, moof: 1, traf: 1, mvex: 1, dinf: 1, edts: 1 };
  function find(u8, list, path) { var b = list.filter(function (x) { return x.type === path[0]; })[0]; if (!b) return null; if (path.length === 1) return b; return find(u8, boxes(u8, b.body, b.end), path.slice(1)); }
  function box(type, parts) {
    var len = 8; parts.forEach(function (p) { len += p.length; });
    var o = new Uint8Array(len), dv = new DataView(o.buffer); dv.setUint32(0, len); for (var k = 0; k < 4; k++) o[4 + k] = type.charCodeAt(k);
    var at = 8; parts.forEach(function (p) { o.set(p, at); at += p.length; }); return o;
  }
  function u32s(arr) { var o = new Uint8Array(arr.length * 4), dv = new DataView(o.buffer); arr.forEach(function (v, k) { dv.setUint32(k * 4, v >>> 0); }); return o; }
  function full(type, ver, flags, parts) { return box(type, [new Uint8Array([ver, (flags >> 16) & 255, (flags >> 8) & 255, flags & 255])].concat(parts)); }

  function defrag(ab) {
    try {
      var u8 = new Uint8Array(ab), dv = new DataView(ab), top = boxes(u8, 0, u8.length);
      var ftyp = top.filter(function (b) { return b.type === 'ftyp'; })[0], moov = top.filter(function (b) { return b.type === 'moov'; })[0];
      if (!ftyp || !moov || !top.some(function (b) { return b.type === 'moof'; })) return null;
      var mv = boxes(u8, moov.body, moov.end), traks = mv.filter(function (b) { return b.type === 'trak'; });
      if (traks.length !== 1) return null;
      var trak = traks[0], tk = boxes(u8, trak.body, trak.end);
      var tkhd = find(u8, tk, ['tkhd']), mdhd = find(u8, tk, ['mdia', 'mdhd']), stsd = find(u8, tk, ['mdia', 'minf', 'stbl', 'stsd']), mvhd = find(u8, mv, ['mvhd']);
      if (!tkhd || !mdhd || !stsd || !mvhd) return null;
      var trackId = dv.getUint32(tkhd.body + (u8[tkhd.body] === 1 ? 20 : 12));
      var mvTs = dv.getUint32(mvhd.body + (u8[mvhd.body] === 1 ? 20 : 12)), mdTs = dv.getUint32(mdhd.body + (u8[mdhd.body] === 1 ? 20 : 12));
      // defaults from trex
      var dDur = 0, dSize = 0, dFlags = 0, trex = find(u8, mv, ['mvex', 'trex']);
      if (trex) { dDur = dv.getUint32(trex.body + 12); dSize = dv.getUint32(trex.body + 16); dFlags = dv.getUint32(trex.body + 20); }
      var sizes = [], durs = [], sync = [], ctts = [], hasCtts = false, chunks = [];
      top.forEach(function (b, bi) {
        if (b.type !== 'moof') return;
        var mf = boxes(u8, b.body, b.end);
        mf.filter(function (x) { return x.type === 'traf'; }).forEach(function (traf) {
          var tb = boxes(u8, traf.body, traf.end), tfhd = tb.filter(function (x) { return x.type === 'tfhd'; })[0]; if (!tfhd) return;
          var tf = dv.getUint32(tfhd.body) & 0xffffff, p = tfhd.body + 8, base = b.start, tDur = dDur, tSize = dSize, tFlags = dFlags;
          if (dv.getUint32(tfhd.body + 4) !== trackId) return;
          if (tf & 1) { base = dv.getUint32(p) * 4294967296 + dv.getUint32(p + 4); p += 8; }
          if (tf & 2) p += 4;
          if (tf & 8) { tDur = dv.getUint32(p); p += 4; }
          if (tf & 0x10) { tSize = dv.getUint32(p); p += 4; }
          if (tf & 0x20) { tFlags = dv.getUint32(p); p += 4; }
          tb.filter(function (x) { return x.type === 'trun'; }).forEach(function (tr) {
            var v = u8[tr.body], fl = dv.getUint32(tr.body) & 0xffffff, n = dv.getUint32(tr.body + 4), q = tr.body + 8, off = base, first = null;
            if (fl & 1) { off = base + dv.getInt32(q); q += 4; } else { var md = top[bi + 1]; off = md && md.type === 'mdat' ? md.body : base; }
            if (fl & 4) { first = dv.getUint32(q); q += 4; }
            var at = off;
            for (var k = 0; k < n; k++) {
              var du = tDur, sz = tSize, sf = k === 0 && first != null ? first : tFlags, co = 0;
              if (fl & 0x100) { du = dv.getUint32(q); q += 4; }
              if (fl & 0x200) { sz = dv.getUint32(q); q += 4; }
              if (fl & 0x400) { sf = dv.getUint32(q); q += 4; }
              if (fl & 0x800) { co = v ? dv.getInt32(q) : dv.getUint32(q); q += 4; if (co) hasCtts = true; }
              durs.push(du); sizes.push(sz); ctts.push(co); if (!(sf & 0x10000)) sync.push(sizes.length);
              chunks.push([at, sz]); at += sz;
            }
          });
        });
      });
      if (!sizes.length) return null;
      // a sample with no duration (the last of a piece, sometimes) would give two frames the same time
      var known = durs.filter(function (d) { return d > 0; }).sort(function (x, y) { return x - y; }), mid = known.length ? known[known.length >> 1] : 1;
      durs = durs.map(function (d) { return d > 0 ? d : mid; });
      var total = 0; sizes.forEach(function (s) { total += s; });
      var mediaDur = 0; durs.forEach(function (d) { mediaDur += d; });
      // the sample tables
      var stts = []; durs.forEach(function (d) { var l = stts[stts.length - 1]; if (l && l[1] === d) l[0]++; else stts.push([1, d]); });
      var sttsB = full('stts', 0, 0, [u32s([stts.length]), u32s([].concat.apply([], stts))]);
      var stszB = full('stsz', 0, 0, [u32s([0, sizes.length]), u32s(sizes)]);
      var stscB = full('stsc', 0, 0, [u32s([1, 1, sizes.length, 1])]);
      var stssB = sync.length && sync.length < sizes.length ? full('stss', 0, 0, [u32s([sync.length]), u32s(sync)]) : null;
      var cttsB = null; if (hasCtts) { var cr = []; ctts.forEach(function (c) { var l = cr[cr.length - 1]; if (l && l[1] === c) l[0]++; else cr.push([1, c]); }); cttsB = full('ctts', 0, 0, [u32s([cr.length]), u32s([].concat.apply([], cr))]); }
      var ftypB = u8.slice(ftyp.start, ftyp.end);
      // durations into copies of mvhd, tkhd, mdhd (version 0 or 1)
      function withDur(b, ts, d, durAt0, durAt1) { var c = u8.slice(b.start, b.end), cd = new DataView(c.buffer), h = b.body - b.start, v1 = c[h] === 1; if (v1) { cd.setUint32(h + durAt1, Math.floor(d / 4294967296)); cd.setUint32(h + durAt1 + 4, d >>> 0); } else cd.setUint32(h + durAt0, d >>> 0); return c; }
      var movieDur = Math.round(mediaDur * mvTs / mdTs);
      var mvhdB = withDur(mvhd, mvTs, movieDur, 16, 24), tkhdB = withDur(tkhd, 0, movieDur, 20, 28), mdhdB = withDur(mdhd, mdTs, mediaDur, 16, 24);
      var mdia = find(u8, tk, ['mdia']), minf = find(u8, tk, ['mdia', 'minf']), mdiaKids = boxes(u8, mdia.body, mdia.end), minfKids = boxes(u8, minf.body, minf.end);
      var build = function (stcoB) {
        var stbl = box('stbl', [u8.slice(stsd.start, stsd.end), sttsB].concat(cttsB ? [cttsB] : []).concat([stscB, stszB, stcoB]).concat(stssB ? [stssB] : []));
        var minfB = box('minf', minfKids.filter(function (x) { return x.type !== 'stbl'; }).map(function (x) { return u8.slice(x.start, x.end); }).concat([stbl]));
        var mdiaB = box('mdia', mdiaKids.map(function (x) { return x.type === 'mdhd' ? mdhdB : x.type === 'minf' ? minfB : u8.slice(x.start, x.end); }));
        var trakB = box('trak', tk.filter(function (x) { return x.type !== 'edts'; }).map(function (x) { return x.type === 'tkhd' ? tkhdB : x.type === 'mdia' ? mdiaB : u8.slice(x.start, x.end); }));
        return box('moov', mv.filter(function (x) { return x.type !== 'mvex' && x.type !== 'trak'; }).map(function (x) { return x.type === 'mvhd' ? mvhdB : u8.slice(x.start, x.end); }).concat([trakB]));
      };
      var moovB = build(full('stco', 0, 0, [u32s([1, 0])]));
      var dataAt = ftypB.length + moovB.length + 8;
      moovB = build(full('stco', 0, 0, [u32s([1, dataAt])]));
      var out = new Uint8Array(ftypB.length + moovB.length + 8 + total), odv = new DataView(out.buffer);
      out.set(ftypB, 0); out.set(moovB, ftypB.length);
      var m = ftypB.length + moovB.length; odv.setUint32(m, 8 + total); out.set([109, 100, 97, 116], m + 4);
      var w = m + 8; chunks.forEach(function (c) { out.set(u8.subarray(c[0], c[0] + c[1]), w); w += c[1]; });
      return out;
    } catch (e) { return null; }
  }
  root.Mp4Fix = { defrag: defrag };
})(typeof window !== 'undefined' ? window : globalThis);
