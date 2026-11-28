// Slip recogniser for the camera: finds the slip code, classifies it, finds the slip outline and locks after 3 matching reads.
// window.SlipDetect.create({ video, onUpdate }) and SlipDetect.fromImage(img). Needs slip.js and qr.js; jsQR when BarcodeDetector is missing.
(function (root) {
  var DECODE_MS = 75, EDGE_MS = 125, HOLD_MS = 350, MIN_QR = 40, EDGE_MAX = 480;
  var LOCK_HITS = 3, LOCK_WINDOW_MS = 1500, SLIPLIKE_MS = 1200;
  var BLUR_MIN = 0.012, STEP_T = 18, SIDE_MIN = 0.6;
  // Slip sides in code widths from the code's top-left corner, used when an edge is not found (K PLUS proportions, widened).
  var FALLBACK = { l: -2.9, t: -3.4, r: 1.3, b: 1.35 };

  var native = null;
  try { if ("BarcodeDetector" in root) native = new root.BarcodeDetector({ formats: ["qr_code"] }); } catch (e) { native = null; }

  function canvas(w, h) { var c = document.createElement("canvas"); c.width = w || 1; c.height = h || 1; return c; }
  function ctx2(c) { return c.getContext("2d", { willReadFrequently: true }); }
  function srcSize(s) { return { w: s.videoWidth || s.naturalWidth || s.width, h: s.videoHeight || s.naturalHeight || s.height }; }

  // Payload to { kind: 'slip'|'pay-qr'|'not-a-slip', slip }.
  function classify(text) {
    var S = root.Slip, P = root.PromptPay;
    var s = S ? S.parse(text) : null;
    if (s && s.slip) return { kind: "slip", slip: s };
    if (P && /^000201/.test(String(text)) && /29\d\d0016A000000677010111/.test(String(text))) return { kind: "pay-qr", slip: null };
    if (P) { var p = P.parse(text); if (p.valid || p.aid) return { kind: "pay-qr", slip: null }; }
    return { kind: "not-a-slip", slip: null };
  }

  // Decodes one QR from a canvas. Resolves { text, corners:[TL,TR,BR,BL] in canvas px } or null.
  // opt.inv: also try inverted. jsQR retries each canvas blurred (kills screen moire) and contrast-stretched.
  function decode(c, cx, opt) {
    opt = opt || {};
    if (native) return native.detect(c).then(function (a) {
      if (!a.length) return null;
      var b = a[0], p = b.cornerPoints;
      return p && p.length === 4 ? { text: b.rawValue, corners: p.map(function (q) { return { x: q.x, y: q.y }; }) } : null;
    }).catch(function () { return jsqrPass(cx.getImageData(0, 0, c.width, c.height), opt.inv); });
    return worker ? viaWorker(c, cx, opt.inv) : Promise.resolve(jsqrPass(cx.getImageData(0, 0, c.width, c.height), opt.inv));
  }

  // Runs in the worker and, as a fallback, on the main thread.
  function jsqrPass(img, inv) {
    var w = img.width, h = img.height, px = img.data, n = w * h, out = null;
    function attempt(a, both) {
      try {
        var q = jsQR(a, w, h, { inversionAttempts: both ? "attemptBoth" : "dontInvert" });
        if (q && q.data) { var L = q.location; out = { text: q.data, corners: [L.topLeftCorner, L.topRightCorner, L.bottomRightCorner, L.bottomLeftCorner].map(function (p) { return { x: p.x, y: p.y }; }) }; }
      } catch (e) { out = null; }
      return out;
    }
    if (typeof jsQR === "undefined") return null;
    if (attempt(px, false)) return out;
    var g = new Uint8Array(n), b = new Uint8Array(n), i, x, y;
    for (i = 0; i < n; i++) g[i] = (px[i * 4] * 77 + px[i * 4 + 1] * 150 + px[i * 4 + 2] * 29) >> 8;
    // One 3x3 box blur.
    for (var pass = 0; pass < 1; pass++) {
      for (y = 0; y < h; y++) for (x = 0; x < w; x++) {
        var x0 = x > 0 ? x - 1 : x, x1 = x < w - 1 ? x + 1 : x, y0 = y > 0 ? y - 1 : y, y1 = y < h - 1 ? y + 1 : y, r0 = y0 * w, r1 = y * w, r2 = y1 * w;
        b[r1 + x] = (g[r0 + x0] + g[r0 + x] + g[r0 + x1] + g[r1 + x0] + g[r1 + x] + g[r1 + x1] + g[r2 + x0] + g[r2 + x] + g[r2 + x1]) / 9;
      }
      var t = g; g = b; b = t;
    }
    var hist = new Uint32Array(256), lo = 0, hi = 255, acc = 0;
    for (i = 0; i < n; i++) hist[g[i]]++;
    for (i = 0; i < 256; i++) { acc += hist[i]; if (acc >= n * 0.02) { lo = i; break; } }
    for (acc = 0, i = 255; i >= 0; i--) { acc += hist[i]; if (acc >= n * 0.02) { hi = i; break; } }
    var k = 255 / Math.max(16, hi - lo), o = new Uint8ClampedArray(n * 4);
    for (i = 0; i < n; i++) { var v = (g[i] - lo) * k; o[i * 4] = o[i * 4 + 1] = o[i * 4 + 2] = v; o[i * 4 + 3] = 255; }
    return attempt(o, inv);
  }

  // jsQR in a worker so the main thread only copies pixels. Falls back to the main thread when a worker cannot start.
  var worker = null, wq = [], base = typeof document !== "undefined" && document.currentScript && document.currentScript.src;
  if (!native && base && root.Worker && root.Blob) try {
    var code = "importScripts(" + JSON.stringify(new URL("vendor/jsQR.js", base).href) + ");var jsqrPass=" + jsqrPass.toString() +
      ";onmessage=function(e){var d=e.data;postMessage(jsqrPass({width:d.w,height:d.h,data:new Uint8ClampedArray(d.b)},d.inv));};";
    worker = new Worker(URL.createObjectURL(new Blob([code], { type: "text/javascript" })));
    worker.onmessage = function (e) { var f = wq.shift(); if (f) f(e.data); };
    worker.onerror = function () { worker = null; while (wq.length) wq.shift()(null); };
  } catch (e) { worker = null; }
  function viaWorker(c, cx, inv) {
    var d = cx.getImageData(0, 0, c.width, c.height);
    return new Promise(function (res) { wq.push(res); worker.postMessage({ b: d.data.buffer, w: c.width, h: c.height, inv: !!inv }, [d.data.buffer]); });
  }

  // Unit square to quad homography (Heckbert). Returns f(u,v) -> {x,y}.
  function homography(q) {
    var x0 = q[0].x, y0 = q[0].y, x1 = q[1].x, y1 = q[1].y, x2 = q[2].x, y2 = q[2].y, x3 = q[3].x, y3 = q[3].y;
    var dx1 = x1 - x2, dx2 = x3 - x2, dy1 = y1 - y2, dy2 = y3 - y2, sx = x0 - x1 + x2 - x3, sy = y0 - y1 + y2 - y3;
    var g = 0, h = 0, den = dx1 * dy2 - dx2 * dy1;
    if (Math.abs(den) > 1e-9) { g = (sx * dy2 - dx2 * sy) / den; h = (dx1 * sy - sx * dy1) / den; }
    var a = x1 - x0 + g * x1, b = x3 - x0 + h * x3, d = y1 - y0 + g * y1, e = y3 - y0 + h * y3;
    return function (u, v) { var w = g * u + h * v + 1; return { x: (a * u + b * v + x0) / w, y: (d * u + e * v + y0) / w }; };
  }

  function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }
  function qrWidth(q) { return (dist(q[0], q[1]) + dist(q[3], q[2]) + dist(q[0], q[3]) + dist(q[1], q[2])) / 4; }

  // Grey image of the source at most EDGE_MAX on its long side.
  function grey(src, c, cx) {
    var z = srcSize(src), k = Math.min(1, EDGE_MAX / Math.max(z.w, z.h));
    c.width = Math.max(1, Math.round(z.w * k)); c.height = Math.max(1, Math.round(z.h * k));
    cx.drawImage(src, 0, 0, c.width, c.height);
    var d = cx.getImageData(0, 0, c.width, c.height).data, g = new Uint8Array(c.width * c.height);
    for (var i = 0, j = 0; i < g.length; i++, j += 4) g[i] = (d[j] * 77 + d[j + 1] * 150 + d[j + 2] * 29) >> 8;
    return { g: g, w: c.width, h: c.height, k: k };
  }

  // Searches outward from the code along each side, in the code's plane, for the strongest straight step edge.
  // Returns { sides:{l,t,r,b}, found:{...}, cut } in code widths.
  function findSides(G, qr) {
    var sq = qr.map(function (p) { return { x: p.x * G.k, y: p.y * G.k }; });
    var H = homography(sq), qw = qrWidth(sq);
    if (qw < 8) return null;
    var step = 1.6 / qw, eps = 2, N = 16;
    function px(x, y) { x = x | 0; y = y | 0; if (x < 0 || y < 0 || x >= G.w || y >= G.h) return -1; return G.g[y * G.w + x]; }
    var cur = { l: FALLBACK.l, t: FALLBACK.t, r: FALLBACK.r, b: FALLBACK.b }, found = { l: false, t: false, r: false, b: false }, hit = {}, edge = {}, outside = {};
    function scan(side, a0, a1) {
      var horiz = side === "t" || side === "b", sgn = side === "l" || side === "t" ? -1 : 1, base = side === "r" || side === "b" ? 1 : 0;
      var best = 0, bestD = null, bestO = 0, border = false;
      for (var d = 0.15; d < 6; d += step) {
        var off = base + sgn * d, pos = 0, neg = 0, n = 0, out = 0, osum = 0;
        for (var i = 0; i < N; i++) {
          var s = a0 + (a1 - a0) * (i + 0.5) / N;
          var p = horiz ? H(s, off) : H(off, s), p2 = horiz ? H(s, off + sgn * 0.02) : H(off + sgn * 0.02, s);
          var nx = p2.x - p.x, ny = p2.y - p.y, nl = Math.hypot(nx, ny) || 1; nx /= nl; ny /= nl;
          var i1 = px(p.x - nx * eps, p.y - ny * eps), i2 = px(p.x - nx * eps * 2, p.y - ny * eps * 2);
          var o1 = px(p.x + nx * eps, p.y + ny * eps), o2 = px(p.x + nx * eps * 2, p.y + ny * eps * 2);
          if (i1 < 0 || i2 < 0 || o1 < 0 || o2 < 0) { out++; continue; }
          var st = (i1 + i2 - o1 - o2) / 2, o3 = px(p.x + nx * 6, p.y + ny * 6); n++; osum += o3 < 0 ? o2 : o3;
          if (st > STEP_T) pos++; else if (st < -STEP_T) neg++;
        }
        if (out > N / 2) { border = true; break; }
        var sc = Math.max(pos, neg) / N;
        if (sc > best + 0.08) { best = sc; bestD = off; bestO = n ? osum / n : 0; }
      }
      return { score: best, at: bestD, border: border, outside: bestO };
    }
    for (var pass = 0; pass < 2; pass++) {
      var hs = pass ? [cur.l + 0.1, cur.r - 0.1] : [-0.1, 1.1], vs = pass ? [cur.t + 0.1, cur.b - 0.1] : [-0.1, 1.1];
      ["t", "b", "l", "r"].forEach(function (side) {
        var r = side === "t" || side === "b" ? scan(side, hs[0], hs[1]) : scan(side, vs[0], vs[1]);
        if (r.score >= SIDE_MIN) { cur[side] = r.at; found[side] = true; } else if (pass) found[side] = false;
        hit[side] = r.border && r.score < SIDE_MIN; edge[side] = r.border; outside[side] = r.outside;
      });
    }
    var cut = (hit.l && !found.l) || (hit.t && !found.t) || (hit.r && !found.r) || (hit.b && !found.b);
    // A side found inside the slip while the slip runs on past the frame: what lies beyond it differs from what lies beyond the other sides.
    ["l", "t", "r", "b"].forEach(function (k) {
      if (!found[k] || !edge[k]) return;
      var o = ["l", "t", "r", "b"].filter(function (j) { return j !== k && found[j]; }).map(function (j) { return outside[j]; }).sort(function (a, b) { return a - b; });
      if (o.length >= 2 && Math.abs(outside[k] - o[o.length >> 1]) > 60) { cut = true; found[k] = false; }
    });
    return { sides: cur, found: found, cut: cut };
  }

  // Quad in source px from code corners and sides in code widths.
  function quadFrom(qr, s) {
    var H = homography(qr);
    return [H(s.l, s.t), H(s.r, s.t), H(s.r, s.b), H(s.l, s.b)];
  }

  // Sharpness and glare over the code, resampled so a module is about 3 px.
  var qc = null, qcx = null;
  function quality(src, qr) {
    if (!qc) { qc = canvas(96, 96); qcx = ctx2(qc); }
    var xs = qr.map(function (p) { return p.x; }), ys = qr.map(function (p) { return p.y; });
    var x0 = Math.min.apply(null, xs), y0 = Math.min.apply(null, ys), bw = Math.max.apply(null, xs) - x0, bh = Math.max.apply(null, ys) - y0;
    if (bw < 4 || bh < 4) return { sharp: 0, glare: false };
    qcx.imageSmoothingEnabled = true; qcx.drawImage(src, x0, y0, bw, bh, 0, 0, 96, 96);
    var d = qcx.getImageData(0, 0, 96, 96).data, g = new Float32Array(96 * 96), hist = new Uint32Array(256);
    for (var i = 0; i < g.length; i++) { g[i] = (d[i * 4] * 77 + d[i * 4 + 1] * 150 + d[i * 4 + 2] * 29) >> 8; hist[g[i] | 0]++; }
    function pct(p) { var t = p * g.length, a = 0; for (var v = 0; v < 256; v++) { a += hist[v]; if (a >= t) return v; } return 255; }
    var lo = pct(0.1), hi = pct(0.9), con = Math.max(8, hi - lo);
    var sum = 0, sum2 = 0, n = 0;
    for (var y = 1; y < 95; y++) for (var x = 1; x < 95; x++) {
      var k = y * 96 + x, l = 4 * g[k] - g[k - 1] - g[k + 1] - g[k - 96] - g[k + 96];
      sum += l; sum2 += l * l; n++;
    }
    var lv = sum2 / n - (sum / n) * (sum / n), sharp = lv / (con * con);
    // Glare: a block of the code with no dark module and near-white mean. Real codes have dark modules everywhere.
    var glare = false, mid = lo + con * 0.5;
    for (var by = 0; by < 4 && !glare; by++) for (var bx = 0; bx < 4 && !glare; bx++) {
      var mn = 255, m = 0;
      for (y = by * 24 + 2; y < by * 24 + 22; y++) for (x = bx * 24 + 2; x < bx * 24 + 22; x++) { var v2 = g[y * 96 + x]; if (v2 < mn) mn = v2; m += v2; }
      if (mn > mid && m / 400 >= 235) glare = true;
    }
    return { sharp: sharp, glare: glare };
  }

  function inside(q, w, h) { for (var i = 0; i < 4; i++) if (q[i].x < 1 || q[i].y < 1 || q[i].x > w - 1 || q[i].y > h - 1) return false; return true; }

  // Reason shown while tracking. Only a code too small to trust or touching the frame edge blocks the lock.
  function gates(z, qr, quad, cut, src) {
    if (qrWidth(qr) < MIN_QR) return { reason: "too-far", block: true };
    if (!inside(qr, z.w, z.h) || qr.some(function (p) { return p.x < 3 || p.y < 3 || p.x > z.w - 3 || p.y > z.h - 3; })) return { reason: "cut-off", block: true };
    if (cut || !inside(quad, z.w, z.h)) return { reason: "cut-off", block: false };
    var q = quality(src, qr);
    if (q.glare) return { reason: "glare", block: false };
    if (q.sharp < BLUR_MIN) return { reason: "too-blurred", block: false };
    return { reason: null, block: false };
  }

  function state(phase, o) {
    o = o || {};
    return { phase: phase, quad: o.quad || null, qr: o.qr || null, stable: o.stable || 0, reason: o.reason === undefined ? null : o.reason,
      payload: o.payload || null, slip: o.slip || null, frame: o.frame || null };
  }

  function clampQuad(q, w, h) { return q.map(function (p) { return { x: Math.min(w, Math.max(0, p.x)), y: Math.min(h, Math.max(0, p.y)) }; }); }

  // Sides not found are clamped to the frame; found sides keep their place so a cut-off can be seen.
  function outline(src, z, qr, G) {
    var f = G ? findSides(G, qr) : null, s = f ? f.sides : FALLBACK, quad = quadFrom(qr, s);
    var allFound = f && f.found.l && f.found.t && f.found.r && f.found.b;
    if (!allFound && inside(qr, z.w, z.h)) {
      var c = clampQuad(quad, z.w, z.h);
      quad = c;
    }
    return { sides: s, quad: quad, cut: f ? f.cut : false, found: f ? f.found : null };
  }

  // Largest bright, roughly rectangular, portrait-ish region (a slip or a phone screen). Quad in source px or null.
  function brightRect(G) {
    var s = Math.max(1, Math.ceil(G.w / 120)), w = Math.floor(G.w / s), h = Math.floor(G.h / s), n = w * h, a = new Uint8Array(n), hist = new Uint32Array(256), i, x, y;
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) {
      var sum = 0; for (var yy = 0; yy < s; yy++) for (var xx = 0; xx < s; xx++) sum += G.g[(y * s + yy) * G.w + x * s + xx];
      a[y * w + x] = sum / (s * s); hist[a[y * w + x]]++;
    }
    // Otsu threshold.
    var tot = 0, sumB = 0, wB = 0, best = 0, thr = 128;
    for (i = 0; i < 256; i++) tot += i * hist[i];
    for (i = 0; i < 256; i++) {
      wB += hist[i]; if (!wB) continue; var wF = n - wB; if (!wF) break;
      sumB += i * hist[i]; var mB = sumB / wB, mF = (tot - sumB) / wF, v = wB * wF * (mB - mF) * (mB - mF);
      if (v > best) { best = v; thr = i; }
    }
    if (thr < 60) return null;
    var lab = new Int32Array(n), q = new Int32Array(n), top = null, topA = 0, id = 0;
    for (i = 0; i < n; i++) {
      if (lab[i] || a[i] <= thr) continue;
      id++; var head = 0, tail = 0, area = 0, e = { s: 1e9, d: -1e9, p: 1e9, m: -1e9 }; q[tail++] = i; lab[i] = id;
      while (head < tail) {
        var k = q[head++], kx = k % w, ky = (k / w) | 0; area++;
        if (kx + ky < e.s) { e.s = kx + ky; e.S = k; } if (kx + ky > e.d) { e.d = kx + ky; e.D = k; }
        if (kx - ky < e.p) { e.p = kx - ky; e.P = k; } if (kx - ky > e.m) { e.m = kx - ky; e.M = k; }
        if (kx > 0 && !lab[k - 1] && a[k - 1] > thr) { lab[k - 1] = id; q[tail++] = k - 1; }
        if (kx < w - 1 && !lab[k + 1] && a[k + 1] > thr) { lab[k + 1] = id; q[tail++] = k + 1; }
        if (ky > 0 && !lab[k - w] && a[k - w] > thr) { lab[k - w] = id; q[tail++] = k - w; }
        if (ky < h - 1 && !lab[k + w] && a[k + w] > thr) { lab[k + w] = id; q[tail++] = k + w; }
      }
      if (area > topA) { topA = area; top = e; }
    }
    if (!top || topA < n * 0.05 || topA > n * 0.92) return null;
    var pt = function (k) { return { x: (k % w + 0.5) * s / G.k, y: (((k / w) | 0) + 0.5) * s / G.k }; };
    var quad = [pt(top.S), pt(top.M), pt(top.D), pt(top.P)];
    var qa = Math.abs((quad[0].x * quad[1].y - quad[1].x * quad[0].y) + (quad[1].x * quad[2].y - quad[2].x * quad[1].y) + (quad[2].x * quad[3].y - quad[3].x * quad[2].y) + (quad[3].x * quad[0].y - quad[0].x * quad[3].y)) / 2;
    var areaPx = topA * (s / G.k) * (s / G.k), qw = (dist(quad[0], quad[1]) + dist(quad[3], quad[2])) / 2, qh = (dist(quad[0], quad[3]) + dist(quad[1], quad[2])) / 2;
    if (!qa || areaPx / qa < 0.72 || qh / qw < 0.85 || qh / qw > 2.6) return null;
    return quad;
  }

  function bbox(q) {
    var xs = q.map(function (p) { return p.x; }), ys = q.map(function (p) { return p.y; });
    return { x: Math.min.apply(null, xs), y: Math.min.apply(null, ys), w: Math.max.apply(null, xs) - Math.min.apply(null, xs), h: Math.max.apply(null, ys) - Math.min.apply(null, ys) };
  }

  // Region of the source drawn at a scale into a canvas, decoded, corners mapped back to source px.
  function region(src, z, c, cx, x0, y0, w, h, k, opt) {
    x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0)); w = Math.min(z.w - x0, Math.ceil(w)); h = Math.min(z.h - y0, Math.ceil(h));
    if (w < 16 || h < 16) return Promise.resolve(null);
    c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
    cx.imageSmoothingEnabled = true; cx.imageSmoothingQuality = "high";
    if (native && opt && opt.soft && "filter" in cx) cx.filter = "blur(1px) contrast(1.5)";
    cx.drawImage(src, x0, y0, w, h, 0, 0, c.width, c.height);
    if ("filter" in cx) cx.filter = "none";
    return decode(c, cx, opt).then(function (r) {
      if (r) r.corners = r.corners.map(function (p) { return { x: x0 + p.x / k, y: y0 + p.y / k }; });
      return r;
    });
  }

  // Native-resolution tiles: half the frame each, on a 3x3 grid.
  // Tiles a third of the frame each on a 3x3 grid, centre first, enlarged up to 2x.
  var TILES = [[1 / 3, 1 / 3], [1 / 3, 2 / 3], [2 / 3, 1 / 3], [0, 1 / 3], [1 / 3, 0], [2 / 3, 2 / 3], [0, 2 / 3], [2 / 3, 0], [0, 0]];
  // Windows of the bright region (left, top as fractions; 0.6 by 0.45 of it), lower right first, where K PLUS puts the code.
  var RECT_WIN = [[0.4, 0.55], [0, 0.55], [0.4, 0.3], [0, 0.3], [0.2, 0.55], [0.2, 0]];
  function tile(src, z, c, cx, i, opt) {
    var t = TILES[i % TILES.length], w = z.w * 0.4, h = z.h * 0.4, k = Math.max(1, Math.min(2, 1280 / w));
    return region(src, z, c, cx, z.w * t[0] * 0.9, z.h * t[1] * 0.9, w, h, k, opt);
  }

  function fromImage(img) {
    var z = srcSize(img), k = Math.min(1, 1600 / Math.max(z.w, z.h)), c = canvas(), cx = ctx2(c), i = 0;
    function next(r) {
      if (r || i >= TILES.length) return r;
      return tile(img, z, c, cx, i++, { inv: true, soft: true }).then(next);
    }
    return region(img, z, c, cx, 0, 0, z.w, z.h, k).then(next).then(function (r) {
      if (!r) return state("searching", { reason: "no-code" });
      var qr = r.corners, cl = classify(r.text);
      if (cl.kind !== "slip") return state("searching", { qr: qr, reason: cl.kind });
      var gc = canvas(), G = grey(img, gc, ctx2(gc)), o = outline(img, z, qr, G);
      var g = gates(z, qr, o.quad, o.cut, img);
      var full = canvas(z.w, z.h); full.getContext("2d").drawImage(img, 0, 0);
      return state(g.block ? "tracking" : "locked", { quad: o.quad, qr: qr, stable: g.block ? 0 : 1, reason: g.reason, payload: r.text, slip: cl.slip, frame: g.block ? null : full });
    });
  }

  // Asks the camera for its highest resolution and continuous focus. Failures are ignored.
  function raiseCamera(video) {
    try {
      var s = video.srcObject, t = s && s.getVideoTracks && s.getVideoTracks()[0];
      if (!t || !t.getCapabilities) return;
      var cap = t.getCapabilities(), c = {}, sizes = [[3840, 2160], [2560, 1440], [1920, 1080]];
      if (cap.width && cap.height) for (var i = 0; i < sizes.length; i++) {
        var a = sizes[i], fits = (cap.width.max >= a[0] && cap.height.max >= a[1]) || (cap.width.max >= a[1] && cap.height.max >= a[0]);
        if (fits) { var land = cap.width.max >= cap.height.max; c.width = { ideal: land ? a[0] : a[1] }; c.height = { ideal: land ? a[1] : a[0] }; break; }
      }
      if (cap.focusMode && cap.focusMode.indexOf("continuous") >= 0) c.advanced = [{ focusMode: "continuous" }];
      if (c.width || c.advanced) t.applyConstraints(c).catch(function () {});
    } catch (e) { /* ignored */ }
  }

  function create(opts) {
    var video = opts.video, onUpdate = opts.onUpdate || function () {};
    var rc = canvas(), rcx = ctx2(rc), gc = canvas(), gcx = ctx2(gc);
    var running = false, busy = false, lastDecode = 0, lastEdge = 0, handle = null, useVFC = "requestVideoFrameCallback" in HTMLVideoElement.prototype;
    var track = null, smooth = null, locked = null, sides = null, cls = null, lastCut = false, found = null, raised = null;
    var hits = [], pass = 0, tileI = 0, rectI = 0, rect = null, rectSince = 0, slipFrame = null;

    function schedule() {
      if (!running) return;
      handle = useVFC ? video.requestVideoFrameCallback(tick) : requestAnimationFrame(tick);
    }
    function emit(s) { try { onUpdate(s); } catch (e) { if (root.console) console.error(e); } }

    // One decode per pass. With a recent code: its neighbourhood enlarged so a module is 3 px or more. Otherwise a cycle of
    // the whole frame, windows of the bright region enlarged 2x, and enlarged tiles. Small screen codes only read enlarged.
    function read(z) {
      var p = pass++, inv = p % 3 === 2;
      if (track && performance.now() - track.at < 1200) {
        // Enlarged, native, then reduced: a soft image reads better smaller.
        var b = bbox(track.qr), qw = qrWidth(track.qr), side = Math.max(qw * 2.2, 120), k = [Math.max(1, Math.min(3, 200 / qw, 1000 / side)), 1, Math.max(0.4, Math.min(1, 90 / qw))][p % 3];
        return region(video, z, rc, rcx, b.x + b.w / 2 - side / 2, b.y + b.h / 2 - side / 2, side, side, k, { inv: inv });
      }
      var step = p % 4;
      if (step === 0) return region(video, z, rc, rcx, 0, 0, z.w, z.h, Math.min(1, (native ? 960 : 800) / Math.max(z.w, z.h)), { inv: inv });
      if ((step === 1 || step === 2) && rect) {
        var r = bbox(rect), wdw = RECT_WIN[rectI++ % RECT_WIN.length], w = r.w * 0.6, h = r.h * 0.45;
        return region(video, z, rc, rcx, r.x + r.w * wdw[0], r.y + r.h * wdw[1], w, h, Math.max(1, Math.min(2, 1000 / Math.max(w, h))), { inv: inv });
      }
      return tile(video, z, rc, rcx, tileI++, { inv: inv });
    }

    function tick() {
      if (!running) return;
      schedule();
      var t = performance.now();
      if (busy || t - lastDecode < DECODE_MS || video.readyState < 2 || !video.videoWidth || locked) return;
      if (raised !== video.srcObject) { raised = video.srcObject; raiseCamera(video); }
      lastDecode = t; busy = true;
      var z = srcSize(video);
      var p = read(z), sync = performance.now() - t;
      p.then(function (r) {
        busy = false;
        if (!running || locked) return;
        var t1 = performance.now(); step(r, z, t1); if (root.__perf) root.__perf.push({ read: sync, step: performance.now() - t1 });
      }, function () { busy = false; });
    }

    // Bright region tracking for slips whose code will not read.
    function watchRect(z, t, G) {
      var q = brightRect(G), diag = Math.hypot(z.w, z.h);
      if (!q) { rect = null; slipFrame = null; return; }
      var moved = !rect || q.some(function (p, i) { return dist(p, rect[i]) > diag * 0.04; });
      if (moved) { rectSince = t; slipFrame = null; }
      rect = q;
    }

    function step(r, z, t) {
      var G = null;
      if (t - lastEdge >= EDGE_MS) { lastEdge = t; G = grey(video, gc, gcx); watchRect(z, t, G); }
      if (r) {
        if (!track || track.text !== r.text) { cls = classify(r.text); sides = null; smooth = null; hits = []; }
        track = { text: r.text, qr: r.corners, at: t };
        hits.push(t); slipFrame = null; rectSince = t;
      } else if (!track || t - track.at > HOLD_MS * 3) {
        track = null; smooth = null; sides = null; hits = [];
        if (rect && t - rectSince >= SLIPLIKE_MS) {
          if (!slipFrame) { slipFrame = canvas(z.w, z.h); slipFrame.getContext("2d").drawImage(video, 0, 0); }
          var st = state("tracking", { quad: rect, reason: "no-code", frame: slipFrame }); st.slipLike = true;
          return emit(st);
        }
        return emit(state("searching", { reason: "no-code" }));
      }
      hits = hits.filter(function (h) { return t - h <= LOCK_WINDOW_MS; });
      var qr = track.qr;
      if (cls.kind !== "slip") return emit(state("searching", { qr: qr, reason: cls.kind }));
      var cut = lastCut;
      if (!sides || G) {
        var o = outline(video, z, qr, G || grey(video, gc, gcx));
        // A side found before and missed now keeps its place, so the outline does not flicker.
        if (sides && found && o.found && !o.cut) ["l", "t", "r", "b"].forEach(function (k) { if (!o.found[k] && found[k]) { o.sides[k] = sides[k]; o.found[k] = true; } });
        sides = o.sides; found = o.found; cut = lastCut = o.cut && !(found.l && found.t && found.r && found.b);
      }
      var quad = quadFrom(qr, sides);
      if (!(found && found.l && found.t && found.r && found.b)) quad = clampQuad(quad, z.w, z.h);
      // Exponential smoothing; snaps when the outline jumps.
      var diag = Math.hypot(z.w, z.h), jump = 0;
      if (smooth) {
        for (var i = 0; i < 4; i++) jump = Math.max(jump, dist(smooth[i], quad[i]));
        if (jump > diag * 0.12) smooth = quad.slice();
        else smooth = smooth.map(function (p, j) { return { x: p.x + (quad[j].x - p.x) * 0.4, y: p.y + (quad[j].y - p.y) * 0.4 }; });
      } else smooth = quad.slice();
      var g = gates(z, qr, quad, cut, video), stable = Math.min(1, hits.length / LOCK_HITS);
      if (r && hits.length >= LOCK_HITS && !g.block) {
        var full = canvas(z.w, z.h); full.getContext("2d").drawImage(video, 0, 0);
        locked = state("locked", { quad: smooth, qr: qr, stable: 1, payload: track.text, slip: cls.slip, frame: full });
        return emit(locked);
      }
      emit(state("tracking", { quad: smooth, qr: qr, stable: stable, reason: g.reason, payload: track.text, slip: cls.slip }));
    }

    return {
      start: function () { if (running) return; running = true; schedule(); },
      stop: function () {
        running = false;
        if (handle !== null) { if (useVFC && video.cancelVideoFrameCallback) video.cancelVideoFrameCallback(handle); else cancelAnimationFrame(handle); }
        handle = null;
      },
      reset: function () { locked = null; track = null; smooth = null; sides = null; found = null; hits = []; rect = null; slipFrame = null; }
    };
  }

  root.SlipDetect = { create: create, fromImage: fromImage, decoder: native ? "BarcodeDetector" : worker ? "jsQR worker" : "jsQR", _classify: classify, _findSides: findSides, _brightRect: brightRect };
})(this);
