// Slip recogniser for the camera: finds the slip code, classifies it, finds the slip outline and locks once it is steady and sharp.
// window.SlipDetect.create({ video, onUpdate }) and SlipDetect.fromImage(img). Needs slip.js and qr.js; jsQR when BarcodeDetector is missing.
(function (root) {
  var DECODE_MS = 75, EDGE_MS = 125, LOCK_S = 0.4, HOLD_MS = 350, MIN_QR = 90, DECODE_MAX = 960, EDGE_MAX = 480;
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
  function decode(c, cx) {
    if (native) return native.detect(c).then(function (a) {
      if (!a.length) return null;
      var b = a[0], p = b.cornerPoints;
      return p && p.length === 4 ? { text: b.rawValue, corners: p.map(function (q) { return { x: q.x, y: q.y }; }) } : null;
    }).catch(function () { return jsqr(c, cx); });
    return worker ? viaWorker(c, cx) : Promise.resolve(jsqr(c, cx));
  }

  // jsQR in a worker so the main thread only copies pixels. Falls back to the main thread when a worker cannot start.
  var worker = null, wq = [], base = typeof document !== "undefined" && document.currentScript && document.currentScript.src;
  if (!native && base && root.Worker && root.Blob) try {
    var code = "importScripts(" + JSON.stringify(new URL("vendor/jsQR.js", base).href) + ");onmessage=function(e){var d=e.data,q=null;" +
      "try{q=jsQR(new Uint8ClampedArray(d.b),d.w,d.h,{inversionAttempts:'dontInvert'});}catch(x){}var L=q&&q.location;" +
      "postMessage(q&&q.data?{text:q.data,corners:[L.topLeftCorner,L.topRightCorner,L.bottomRightCorner,L.bottomLeftCorner]}:null);};";
    worker = new Worker(URL.createObjectURL(new Blob([code], { type: "text/javascript" })));
    worker.onmessage = function (e) { var f = wq.shift(); if (f) f(e.data); };
    worker.onerror = function () { worker = null; while (wq.length) wq.shift()(null); };
  } catch (e) { worker = null; }
  function viaWorker(c, cx) {
    var d = cx.getImageData(0, 0, c.width, c.height);
    return new Promise(function (res) { wq.push(res); worker.postMessage({ b: d.data.buffer, w: c.width, h: c.height }, [d.data.buffer]); });
  }
  function jsqr(c, cx) {
    if (!root.jsQR) return null;
    var q = root.jsQR(cx.getImageData(0, 0, c.width, c.height).data, c.width, c.height, { inversionAttempts: "dontInvert" });
    if (!q || !q.data) return null;
    var L = q.location;
    return { text: q.data, corners: [L.topLeftCorner, L.topRightCorner, L.bottomRightCorner, L.bottomLeftCorner].map(function (p) { return { x: p.x, y: p.y }; }) };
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

  function gates(z, qr, quad, cut, src) {
    if (qrWidth(qr) < MIN_QR) return "too-far";
    if (cut || !inside(quad, z.w, z.h)) return "cut-off";
    var q = quality(src, qr);
    if (q.glare) return "glare";
    if (q.sharp < BLUR_MIN) return "too-blurred";
    return null;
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

  function fromImage(img) {
    var z = srcSize(img), k = Math.min(1, 1600 / Math.max(z.w, z.h)), c = canvas(Math.round(z.w * k), Math.round(z.h * k)), cx = ctx2(c);
    cx.drawImage(img, 0, 0, c.width, c.height);
    return decode(c, cx).then(function (r) {
      if (!r) return state("searching", { reason: "no-code" });
      var qr = r.corners.map(function (p) { return { x: p.x / k, y: p.y / k }; }), cl = classify(r.text);
      if (cl.kind !== "slip") return state("searching", { qr: qr, reason: cl.kind });
      var gc = canvas(), G = grey(img, gc, ctx2(gc)), o = outline(img, z, qr, G);
      var why = gates(z, qr, o.quad, o.cut, img);
      var full = canvas(z.w, z.h); full.getContext("2d").drawImage(img, 0, 0);
      return state(why ? "tracking" : "locked", { quad: o.quad, qr: qr, stable: why ? 0 : 1, reason: why, payload: r.text, slip: cl.slip, frame: why ? null : full });
    });
  }

  function create(opts) {
    var video = opts.video, onUpdate = opts.onUpdate || function () {};
    var dc = canvas(), dcx = ctx2(dc), rc = canvas(), rcx = ctx2(rc), gc = canvas(), gcx = ctx2(gc);
    var running = false, busy = false, lastDecode = 0, lastEdge = 0, handle = null, useVFC = "requestVideoFrameCallback" in HTMLVideoElement.prototype;
    var track = null, smooth = null, stable = 0, lastT = 0, locked = null, sides = null, cls = null, lastCut = false, found = null, rawPrev = null;

    function schedule() {
      if (!running) return;
      handle = useVFC ? video.requestVideoFrameCallback(tick) : requestAnimationFrame(tick);
    }
    function emit(s) { try { onUpdate(s); } catch (e) { if (root.console) console.error(e); } }

    // Code read: around the last code first (cheaper and sharper), else the whole frame at most DECODE_MAX.
    function read(z) {
      if (track && performance.now() - track.at < 1000) {
        var b = track.qr, xs = b.map(function (p) { return p.x; }), ys = b.map(function (p) { return p.y; });
        var cx0 = (Math.min.apply(null, xs) + Math.max.apply(null, xs)) / 2, cy0 = (Math.min.apply(null, ys) + Math.max.apply(null, ys)) / 2;
        var s = qrWidth(b) * 2.6, x0 = Math.max(0, cx0 - s / 2), y0 = Math.max(0, cy0 - s / 2), w = Math.min(z.w - x0, s), h = Math.min(z.h - y0, s);
        var k = Math.min(1, (native ? 640 : 400) / Math.max(w, h));
        rc.width = Math.max(1, Math.round(w * k)); rc.height = Math.max(1, Math.round(h * k));
        rcx.drawImage(video, x0, y0, w, h, 0, 0, rc.width, rc.height);
        return decode(rc, rcx).then(function (r) {
          if (r) { r.corners = r.corners.map(function (p) { return { x: x0 + p.x / k, y: y0 + p.y / k }; }); return r; }
          return whole(z);
        });
      }
      return whole(z);
    }
    function whole(z) {
      var k = Math.min(1, (native ? DECODE_MAX : 720) / Math.max(z.w, z.h));
      dc.width = Math.round(z.w * k); dc.height = Math.round(z.h * k);
      dcx.drawImage(video, 0, 0, dc.width, dc.height);
      return decode(dc, dcx).then(function (r) {
        if (r) r.corners = r.corners.map(function (p) { return { x: p.x / k, y: p.y / k }; });
        return r;
      });
    }

    function tick() {
      if (!running) return;
      schedule();
      var t = performance.now();
      if (busy || t - lastDecode < DECODE_MS || video.readyState < 2 || !video.videoWidth || locked) return;
      lastDecode = t; busy = true;
      var z = srcSize(video);
      var p = read(z), sync = performance.now() - t;
      p.then(function (r) {
        busy = false;
        if (!running || locked) return;
        var t1 = performance.now(); step(r, z, t1); if (root.__perf) root.__perf.push({ read: sync, step: performance.now() - t1 });
      }, function () { busy = false; });
    }

    function step(r, z, t) {
      var dt = lastT ? Math.min(0.25, (t - lastT) / 1000) : 0; lastT = t;
      if (r) {
        if (!track || track.text !== r.text) { cls = classify(r.text); sides = null; smooth = null; rawPrev = null; stable = 0; }
        track = { text: r.text, qr: r.corners, at: t };
      } else if (!track || t - track.at > HOLD_MS) {
        track = null; smooth = null; stable = 0; sides = null; rawPrev = null;
        return emit(state("searching", { reason: "no-code" }));
      }
      var qr = track.qr;
      if (cls.kind !== "slip") { stable = 0; return emit(state("searching", { qr: qr, reason: cls.kind })); }
      var cut = false;
      if (!sides || t - lastEdge >= EDGE_MS) {
        lastEdge = t;
        var o = outline(video, z, qr, grey(video, gc, gcx));
        // A side found before and missed now keeps its place, so the outline does not flicker.
        if (sides && found && o.found && !o.cut) ["l", "t", "r", "b"].forEach(function (k) { if (!o.found[k] && found[k]) { o.sides[k] = sides[k]; o.found[k] = true; } });
        sides = o.sides; found = o.found; cut = lastCut = o.cut && !(found.l && found.t && found.r && found.b);
      } else cut = lastCut;
      var quad = quadFrom(qr, sides);
      if (!(found && found.l && found.t && found.r && found.b)) quad = clampQuad(quad, z.w, z.h);
      // Exponential smoothing; snaps when the outline jumps.
      var diag = Math.hypot(z.w, z.h), move = 0, jump = 0;
      if (smooth) {
        for (var i = 0; i < 4; i++) { jump = Math.max(jump, dist(smooth[i], quad[i])); move = Math.max(move, rawPrev ? dist(rawPrev[i], qr[i]) : diag); }
        rawPrev = qr;
        if (jump > diag * 0.12) smooth = quad.slice();
        else smooth = smooth.map(function (p, j) { return { x: p.x + (quad[j].x - p.x) * 0.35, y: p.y + (quad[j].y - p.y) * 0.35 }; });
      } else { smooth = quad.slice(); rawPrev = qr; }
      var why = r ? gates(z, qr, quad, cut, video) : "no-code";
      if (!why && move < diag * 0.008 && jump < diag * 0.05) stable = Math.min(1, stable + dt / LOCK_S);
      else if (why || move > diag * 0.025) stable = 0;
      else stable = Math.max(0, stable - dt / LOCK_S);
      if (stable >= 1 && !why) {
        var full = canvas(z.w, z.h); full.getContext("2d").drawImage(video, 0, 0);
        locked = state("locked", { quad: smooth, qr: qr, stable: 1, payload: track.text, slip: cls.slip, frame: full });
        return emit(locked);
      }
      emit(state("tracking", { quad: smooth, qr: qr, stable: stable, reason: why, payload: track.text, slip: cls.slip }));
    }

    return {
      start: function () { if (running) return; running = true; schedule(); },
      stop: function () {
        running = false;
        if (handle !== null) { if (useVFC && video.cancelVideoFrameCallback) video.cancelVideoFrameCallback(handle); else cancelAnimationFrame(handle); }
        handle = null;
      },
      reset: function () { locked = null; track = null; smooth = null; stable = 0; sides = null; found = null; rawPrev = null; lastT = 0; }
    };
  }

  root.SlipDetect = { create: create, fromImage: fromImage, decoder: native ? "BarcodeDetector" : worker ? "jsQR worker" : "jsQR", _classify: classify, _findSides: findSides };
})(this);
