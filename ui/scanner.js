// Verify scanner: live camera, slip outline, freeze, flattened card, checks as they resolve, verdict.
// Every verification rule lives in scan.js (window.ScanCore); this file only draws.
(function () {
  "use strict";
  var core = window.ScanCore;
  if (!core || !core.video) return;
  core.external = true;
  var $ = function (id) { return document.getElementById(id); };
  var G = core.G, esc = core.esc, baht = core.baht;
  var RM = window.matchMedia("(prefers-reduced-motion: reduce)");
  var BLUE = "26,140,255";

  // ---- Stand-in recogniser, same shape as ui/detect.js. Used only while window.SlipDetect is missing.
  var StandIn = (function () {
    var native = null;
    try { if ("BarcodeDetector" in window) native = new BarcodeDetector({ formats: ["qr_code"] }); } catch (e) { native = null; }
    function findQR(c, x) {
      if (native) return native.detect(c).then(function (a) { return a.length && a[0].cornerPoints && a[0].cornerPoints.length === 4 ? { data: a[0].rawValue, pts: a[0].cornerPoints } : null; }).catch(function () { return null; });
      var q = jsQR(x.getImageData(0, 0, c.width, c.height).data, c.width, c.height, { inversionAttempts: "dontInvert" });
      return Promise.resolve(q && q.data ? { data: q.data, pts: [q.location.topLeftCorner, q.location.topRightCorner, q.location.bottomRightCorner, q.location.bottomLeftCorner] } : null);
    }
    // The slip outline from the code: march out from the code along its own axes while the paper stays light.
    function outline(c, x, pts) {
      var W = c.width, H = c.height, d = x.getImageData(0, 0, W, H).data;
      var lum = function (px, py) { px = Math.round(px); py = Math.round(py); if (px < 0 || py < 0 || px >= W || py >= H) return -1; var i = (py * W + px) * 4; return d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11; };
      var o = pts[0], u = { x: (pts[1].x - pts[0].x + pts[2].x - pts[3].x) / 2, y: (pts[1].y - pts[0].y + pts[2].y - pts[3].y) / 2 },
        v = { x: (pts[3].x - pts[0].x + pts[2].x - pts[1].x) / 2, y: (pts[3].y - pts[0].y + pts[2].y - pts[1].y) / 2 };
      var at = function (a, b) { return { x: o.x + a * u.x + b * v.x, y: o.y + a * u.y + b * v.y }; };
      var paper = Math.max(lum(at(-0.08, 0.5).x, at(-0.08, 0.5).y), lum(at(1.08, 0.5).x, at(1.08, 0.5).y), lum(at(0.5, 1.08).x, at(0.5, 1.08).y));
      if (paper < 90) return null;
      var thr = paper * 0.62, cut = false;
      function march(axis, sign, from) {
        var t = from, miss = 0;
        for (var k = 0; k < 120; k++) {
          var n = t + sign * 0.08, sum = 0, cnt = 0, out = false;
          for (var j = 0; j <= 8; j++) { var w = j / 8; var p = axis === "a" ? at(n, w) : at(w, n); var l = lum(p.x, p.y); if (l < 0) { out = true; break; } sum += l; cnt++; }
          if (out) { cut = true; return t; }
          if (sum / cnt < thr) { if (++miss >= 2) return t - sign * 0.08; } else miss = 0;
          t = n;
          if (Math.abs(t) > 14) return t;
        }
        return t;
      }
      var aL = march("a", -1, 0), aR = march("a", 1, 1), bT = march("b", -1, 0), bB = march("b", 1, 1);
      return { quad: [at(aL, bT), at(aR, bT), at(aR, bB), at(aL, bB)], cut: cut };
    }
    function isPay(s) { return /^000201/.test(String(s || "").replace(/\s+/g, "")); }
    function analyse(c, x, now) {
      return findQR(c, x).then(function (q) {
        var st = { phase: "searching", quad: null, qr: null, stable: 0, reason: "no-code", payload: null, slip: null, frame: null };
        if (!q) return st;
        st.qr = q.pts; st.payload = q.data;
        var r = Slip.parse(q.data);
        if (!r.slip) { st.reason = isPay(q.data) ? "pay-qr" : "not-a-slip"; return st; }
        st.slip = r;
        var side = Math.hypot(q.pts[1].x - q.pts[0].x, q.pts[1].y - q.pts[0].y);
        var ol = outline(c, x, q.pts);
        st.quad = ol ? ol.quad : null; st.phase = "tracking"; st.reason = null;
        if (side < Math.min(c.width, c.height) * 0.05) st.reason = "too-far";
        // The stand-in clamps a slip that runs off the frame instead of refusing it.
        if (st.quad) st.quad = st.quad.map(function (p) { return { x: Math.max(0, Math.min(c.width - 1, p.x)), y: Math.max(0, Math.min(c.height - 1, p.y)) }; });
        return st;
      });
    }
    function scaleState(st, k) {
      var m = function (a) { return a ? a.map(function (p) { return { x: p.x / k, y: p.y / k }; }) : null; };
      st.quad = m(st.quad); st.qr = m(st.qr); return st;
    }
    function grab(src, max) {
      var w = src.videoWidth || src.naturalWidth || src.width, h = src.videoHeight || src.naturalHeight || src.height, k = Math.min(1, max / Math.max(w, h));
      var c = document.createElement("canvas"); c.width = Math.round(w * k); c.height = Math.round(h * k);
      var x = c.getContext("2d", { willReadFrequently: true }); x.drawImage(src, 0, 0, c.width, c.height);
      return { c: c, x: x, k: k, w: w, h: h };
    }
    function full(src) { var g = grab(src, 99999); return g.c; }
    return {
      create: function (o) {
        var on = false, timer = 0, armed = true, prev = null, stable = 0, last = 0, busy = false;
        function step() {
          if (!on) return;
          timer = setTimeout(step, 90);
          var vd = o.video; if (busy || !armed || vd.readyState < 2 || !vd.videoWidth) return;
          busy = true;
          var g = grab(vd, 720), now = performance.now();
          analyse(g.c, g.x, now).then(function (st) {
            busy = false; if (!on || !armed) return;
            scaleState(st, g.k);
            var dt = Math.min(0.3, (now - (last || now)) / 1000); last = now;
            if (st.quad && !st.reason) {
              var diag = Math.hypot(g.w, g.h), mv = prev ? st.quad.reduce(function (s, p, i) { return s + Math.hypot(p.x - prev[i].x, p.y - prev[i].y); }, 0) / 4 / diag : 1;
              stable = mv < 0.012 ? Math.min(1, stable + dt / 0.4) : Math.max(0, stable - 0.4);
            } else stable = Math.max(0, stable - 0.5);
            prev = st.quad; st.stable = stable;
            if (st.phase === "tracking" && stable >= 1) { st.phase = "locked"; st.frame = full(vd); armed = false; }
            o.onUpdate(st);
          }, function () { busy = false; });
        }
        return { start: function () { if (on) return; on = true; step(); }, stop: function () { on = false; clearTimeout(timer); }, reset: function () { armed = true; stable = 0; prev = null; } };
      },
      fromImage: function (img) {
        var g = grab(img, 1280);
        return analyse(g.c, g.x, 0).then(function (st) { scaleState(st, g.k); if (st.phase === "tracking" && !st.reason) { st.phase = "locked"; st.stable = 1; } st.frame = full(img); return st; });
      }
    };
  })();
  var Det = function () { return window.SlipDetect || StandIn; };

  // ---- Perspective flattening: homography from the unit square to the quad, drawn as a triangle mesh.
  // Maps a point in video pixels back to the unit square of the slip (inverse of homography).
  function unmap(q) {
    var x0 = q[0].x, y0 = q[0].y, x1 = q[1].x, y1 = q[1].y, x2 = q[2].x, y2 = q[2].y, x3 = q[3].x, y3 = q[3].y;
    var dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
    var den = dx1 * dy2 - dx2 * dy1, g = (dx3 * dy2 - dx2 * dy3) / den, h = (dx1 * dy3 - dx3 * dy1) / den;
    var a = x1 - x0 + g * x1, b = x3 - x0 + h * x3, d = y1 - y0 + g * y1, e = y3 - y0 + h * y3, c = x0, f = y0;
    var A = e - f * h, B = c * h - b, C = b * f - c * e, D = f * g - d, E = a - c * g, F = c * d - a * f, Gg = d * h - e * g, Hh = b * g - a * h, I = a * e - b * d;
    return function (x, y) { var w = Gg * x + Hh * y + I; return { u: (A * x + B * y + C) / w, v: (D * x + E * y + F) / w }; };
  }
  function homography(q) {
    var x0 = q[0].x, y0 = q[0].y, x1 = q[1].x, y1 = q[1].y, x2 = q[2].x, y2 = q[2].y, x3 = q[3].x, y3 = q[3].y;
    var dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
    var den = dx1 * dy2 - dx2 * dy1, g = (dx3 * dy2 - dx2 * dy3) / den, h = (dx1 * dy3 - dx3 * dy1) / den;
    var a = x1 - x0 + g * x1, b = x3 - x0 + h * x3, d = y1 - y0 + g * y1, e = y3 - y0 + h * y3;
    return function (u, v) { var w = g * u + h * v + 1; return { x: (a * u + b * v + x0) / w, y: (d * u + e * v + y0) / w }; };
  }
  function tri(x, img, s0, s1, s2, d0, d1, d2) {
    x.save(); x.beginPath();
    // Expand the clip by half a pixel so seams do not show.
    var cx = (d0.x + d1.x + d2.x) / 3, cy = (d0.y + d1.y + d2.y) / 3, ex = function (p) { var dx = p.x - cx, dy = p.y - cy, l = Math.hypot(dx, dy) || 1; return { x: p.x + dx / l * 0.7, y: p.y + dy / l * 0.7 }; };
    var e0 = ex(d0), e1 = ex(d1), e2 = ex(d2);
    x.moveTo(e0.x, e0.y); x.lineTo(e1.x, e1.y); x.lineTo(e2.x, e2.y); x.closePath(); x.clip();
    var den = (s1.x - s0.x) * (s2.y - s0.y) - (s2.x - s0.x) * (s1.y - s0.y);
    if (Math.abs(den) < 1e-6) { x.restore(); return; }
    var m11 = ((d1.x - d0.x) * (s2.y - s0.y) - (d2.x - d0.x) * (s1.y - s0.y)) / den, m12 = ((d1.y - d0.y) * (s2.y - s0.y) - (d2.y - d0.y) * (s1.y - s0.y)) / den;
    var m21 = ((d2.x - d0.x) * (s1.x - s0.x) - (d1.x - d0.x) * (s2.x - s0.x)) / den, m22 = ((d2.y - d0.y) * (s1.x - s0.x) - (d1.y - d0.y) * (s2.x - s0.x)) / den;
    x.transform(m11, m12, m21, m22, d0.x - m11 * s0.x - m21 * s0.y, d0.y - m12 * s0.x - m22 * s0.y);
    x.drawImage(img, 0, 0); x.restore();
  }
  function flatten(img, q, maxW) {
    var wd = (Math.hypot(q[1].x - q[0].x, q[1].y - q[0].y) + Math.hypot(q[2].x - q[3].x, q[2].y - q[3].y)) / 2;
    var ht = (Math.hypot(q[3].x - q[0].x, q[3].y - q[0].y) + Math.hypot(q[2].x - q[1].x, q[2].y - q[1].y)) / 2;
    var k = Math.min(1.5, maxW / wd), c = document.createElement("canvas"); c.width = Math.round(wd * k); c.height = Math.round(ht * k);
    var x = c.getContext("2d"), H2 = homography(q), N = 10;
    x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height);
    for (var i = 0; i < N; i++) for (var j = 0; j < N; j++) {
      var u0 = i / N, u1 = (i + 1) / N, v0 = j / N, v1 = (j + 1) / N;
      var s00 = H2(u0, v0), s10 = H2(u1, v0), s11 = H2(u1, v1), s01 = H2(u0, v1);
      var d00 = { x: u0 * c.width, y: v0 * c.height }, d10 = { x: u1 * c.width, y: v0 * c.height }, d11 = { x: u1 * c.width, y: v1 * c.height }, d01 = { x: u0 * c.width, y: v1 * c.height };
      tri(x, img, s00, s10, s11, d00, d10, d11); tri(x, img, s00, s11, s01, d00, d11, d01);
    }
    return c;
  }


  // ---- Saved slip images: IndexedDB, 60 at most, oldest dropped.
  var dbp = null;
  function db() {
    if (dbp) return dbp;
    dbp = new Promise(function (ok, no) { var r = indexedDB.open("slipimgs", 1); r.onupgradeneeded = function () { r.result.createObjectStore("img", { keyPath: "id" }); }; r.onsuccess = function () { ok(r.result); }; r.onerror = function () { no(r.error); }; });
    return dbp;
  }
  function imgAll() { return db().then(function (d) { return new Promise(function (ok) { var q = d.transaction("img").objectStore("img").getAll(); q.onsuccess = function () { ok(q.result || []); }; q.onerror = function () { ok([]); }; }); }).catch(function () { return []; }); }
  function imgPut(rec) {
    return db().then(function (d) {
      var st = d.transaction("img", "readwrite").objectStore("img"); st.put(rec);
      return imgAll().then(function (l) { if (l.length <= 60) return; l.sort(function (a, b) { return a.time < b.time ? -1 : 1; }); var t = d.transaction("img", "readwrite").objectStore("img"); l.slice(0, l.length - 60).forEach(function (r) { t.delete(r.id); }); });
    }).catch(function () {});
  }
  function imgPatch(id, p) { return db().then(function (d) { var st = d.transaction("img", "readwrite").objectStore("img"), g = st.get(id); g.onsuccess = function () { if (g.result) st.put(Object.assign(g.result, p)); }; }).catch(function () {}); }
  function imgFind(fn) { return imgAll().then(function (l) { return l.filter(fn).sort(function (a, b) { return a.time < b.time ? 1 : -1; })[0] || null; }); }
  function small(c) { var k = Math.min(1, 700 / Math.max(c.width, c.height)), o = document.createElement("canvas"); o.width = Math.round(c.width * k); o.height = Math.round(c.height * k); o.getContext("2d").drawImage(c, 0, 0, o.width, o.height); return o.toDataURL("image/jpeg", 0.6); }
  core.onPast = function (c) {
    imgFind(function (r) { return r.id === c.id; }).then(function (r) {
      var b = document.getElementById("lv-card"); if (!r || !b || b.querySelector(".sc-past")) return;
      b.insertAdjacentHTML("beforebegin", '<img class="sc-past" alt="Slip" src="' + r.url + '">');
    });
  };
  // A ledger row with a saved slip opens it.
  var viewer = document.createElement("div"); viewer.className = "sc-viewer"; viewer.hidden = true; viewer.setAttribute("role", "dialog"); viewer.setAttribute("aria-label", "Slip");
  document.body.appendChild(viewer);
  viewer.addEventListener("click", function () { viewer.hidden = true; });
  document.getElementById("l-list").addEventListener("click", function (e) {
    var it = e.target.closest("[data-eid]"); if (!it) return;
    var id = it.getAttribute("data-eid");
    imgFind(function (r) { return r.entryId === id; }).then(function (r) {
      if (!r) return;
      var st = function (x) { return x.state === "pass" ? "Pass" : x.state === "fail" ? "Fail" : x.state === "warn" ? "Check" : esc(x.text || ""); };
      viewer.innerHTML = '<div class="sc-proof"><h2>Payment proof</h2><img alt="Slip" src="' + r.url + '"><div class="sc-rows">' +
        (r.rows || []).map(function (x) { return '<div class="sc-row ' + (x.state || "none") + '"><span>' + esc(x.label) + "</span><em>" + st(x) + "</em></div>"; }).join("") + "</div></div>";
      viewer.hidden = false;
    });
  });
  function mount(cam, opts) {
  // ---- DOM
  var o = opts || {}, compact = !!o.compact, mirror = o.facing === "user", useCore = !compact && cam === document.getElementById("cam") && o.facing !== "user";
  var el = function (k) { return cam.querySelector('[data-sc="' + k + '"]'); };
  var video = useCore ? core.video : document.createElement("video"), own = null, alive = true;
  if (!useCore) { video.setAttribute("playsinline", ""); video.muted = true; video.autoplay = true; video.className = "sc-video"; cam.appendChild(video); }
  cam.classList.add("sc"); if (compact) cam.classList.add("sc-compact"); if (mirror) cam.classList.add("sc-mirror");
  var stream = function () { return useCore ? core.stream() : own; };
  var phaseNow = "";
  function emit(phase, reason) { if (o.onState && (phase !== phaseNow || reason !== emit.r)) { phaseNow = phase; emit.r = reason; o.onState({ phase: phase, reason: reason || null, hint: hintWant || null }); } }
  if (!useCore) {
    var get = core.fakeStream ? core.fakeStream() : navigator.mediaDevices && navigator.mediaDevices.getUserMedia ?
      navigator.mediaDevices.getUserMedia({ video: { facingMode: mirror ? "user" : "environment", width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false }) : Promise.reject(new Error("none"));
    get.then(function (st) { if (!alive) { st.getTracks().forEach(function (t) { t.stop(); }); return; } own = st; video.srcObject = st; video.play().catch(function () {}); },
      function () { setHint("no-camera"); });
  }
  var freeze = document.createElement("canvas"); freeze.className = "sc-freeze"; freeze.hidden = true;
  var ov = document.createElement("canvas"); ov.className = "sc-ov"; ov.setAttribute("aria-hidden", "true");
  var hintEl = document.createElement("div"); hintEl.className = "sc-hint"; hintEl.setAttribute("role", "status");
  hintEl.innerHTML = '<span class="sc-h on"></span><span class="sc-h"></span>';
  var closeBtn = document.createElement("button"); closeBtn.className = "sc-btn sc-close"; closeBtn.type = "button"; closeBtn.setAttribute("aria-label", "Close");
  closeBtn.innerHTML = '<svg class="glyph" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  var bar = document.createElement("div"); bar.className = "sc-bar";
  bar.innerHTML = '<button class="sc-thumb" data-sc="sc-thumb" type="button" aria-label="Checks"></button>' +
    '<button class="sc-shutter" data-sc="sc-shutter" type="button" hidden><i></i><span>Capture anyway</span></button>' +
    '<button class="sc-snap" data-sc="sc-snap" type="button" aria-label="Take photo" hidden><i></i></button>' +
    '<button class="sc-skip" data-sc="sc-skip" type="button" hidden>Skip</button><span class="sc-gap"></span>';
  var stage = document.createElement("div"); stage.className = "sc-stage"; stage.hidden = true; stage.setAttribute("role", "alertdialog"); stage.setAttribute("aria-live", "polite");
  stage.innerHTML = '<div class="sc-card" data-sc="sc-card"><canvas data-sc="sc-cardc"></canvas><i class="sc-band" data-sc="sc-band"></i></div><p class="sc-doing" data-sc="sc-doing"></p>' +
    '<div class="sc-body" data-sc="sc-body"><div class="sc-verdict" data-sc="sc-verdict"><span class="sc-vg" data-sc="sc-vg"></span><div><p class="sc-vt" data-sc="sc-vt"></p><p class="sc-va" data-sc="sc-va"></p></div></div>' +
    '<p class="sc-sub" data-sc="sc-sub"></p><p class="sc-line" data-sc="sc-line"></p><div class="sc-rows" data-sc="sc-rows"></div></div>' +
    '<div class="sc-acts" data-sc="sc-acts"></div>';
  [freeze, ov, hintEl, closeBtn, bar, stage].forEach(function (el) { cam.appendChild(el); });
  if (compact) { closeBtn.hidden = true; bar.querySelector(".sc-thumb").hidden = true; }
  var stepEl = document.createElement("div"); stepEl.className = "sc-step"; cam.appendChild(stepEl);
  var chip = document.createElement("div"); chip.className = "sc-chip"; chip.hidden = true; cam.appendChild(chip);
  if (!compact || o.product) cam.classList.add("sc-steps");
  var card = el("sc-card"), cardc = el("sc-cardc"), band = el("sc-band");

  // ---- Hint: each line holds at least 0.6 s, then crossfades.
  var HINT = { "no-camera": "No camera found", searching: "Hold the slip inside the frame", "no-code": "Hold the slip inside the frame", "not-slip": "That is not a payment slip", "too-far": "Move closer", "too-blurred": "Hold steady", tracking: "Hold steady",
    glare: "Too much glare", "pay-qr": "That is a payment code, not a slip", "not-a-slip": "Not a bank slip", "cut-off": "Keep the whole slip in view", locked: "" };
  if (mirror) HINT.searching = HINT["no-code"] = "Show your payment slip to the camera";
  var HG = { "pay-qr": "qr", "not-a-slip": "warning", glare: "warning", "cut-off": "verify", "too-far": "search" };
  var hintNow = null, hintAt = 0, hintWant = HINT.searching, hintKey = "searching";
  function setHint(key) { hintKey = key; hintWant = HINT[key] != null ? HINT[key] : HINT.searching; }
  function pumpHint(t) {
    if (hintWant === hintNow || t - hintAt < 600) return;
    hintNow = hintWant; hintAt = t;
    var spans = hintEl.querySelectorAll(".sc-h"), on = hintEl.querySelector(".sc-h.on"), off = on === spans[0] ? spans[1] : spans[0];
    off.innerHTML = hintNow ? G(HG[hintKey] || "verify", 18) + "<span>" + esc(hintNow) + "</span>" : "";
    on.classList.remove("on"); off.classList.add("on");
    hintEl.classList.toggle("gone", !hintNow);
  }

  // ---- Geometry: video pixels to the object-fit: cover box.
  var W = 0, H = 0, dpr = 1;
  function resize() {
    W = cam.clientWidth; H = cam.clientHeight; dpr = Math.min(2, window.devicePixelRatio || 1);
    [ov, freeze].forEach(function (c) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); });
  }
  window.addEventListener("resize", resize);
  if (window.ResizeObserver) new ResizeObserver(resize).observe(cam);
  function map(vw, vh) { var s = Math.max(W / vw, H / vh); return { s: s, x: (W - vw * s) / 2, y: (H - vh * s) / 2 }; }
  function toScreen(q, vw, vh) { var m = map(vw, vh); return q.map(function (p) { return { x: m.x + p.x * m.s, y: m.y + p.y * m.s }; }); }

  // ---- Overlay spring: critically damped, response 0.3 s.
  var cur = null, vel = null, tgt = null, alpha = 0, stab = 0, lostAt = 0, dim = 0, mode = "live", lockQuad = null;
  var OMEGA = 2 * Math.PI / 0.3;
  function stepSpring(dt) {
    if (!tgt) return;
    if (!cur) {
      var cx = (tgt[0].x + tgt[2].x) / 2, cy = (tgt[0].y + tgt[2].y) / 2;
      cur = tgt.map(function (p) { return { x: cx + (p.x - cx) * 1.08, y: cy + (p.y - cy) * 1.08 }; });
      vel = tgt.map(function () { return { x: 0, y: 0 }; });
    }
    if (RM.matches) { cur = tgt.map(function (p) { return { x: p.x, y: p.y }; }); return; }
    for (var i = 0; i < 4; i++) ["x", "y"].forEach(function (k) {
      var a = -OMEGA * OMEGA * (cur[i][k] - tgt[i][k]) - 2 * OMEGA * vel[i][k];
      vel[i][k] += a * dt; cur[i][k] += vel[i][k] * dt;
    });
  }
  function roundPoly(x, q, r) {
    x.beginPath();
    for (var i = 0; i < 4; i++) {
      var a = q[(i + 3) % 4], b = q[i], c = q[(i + 1) % 4];
      var la = Math.hypot(a.x - b.x, a.y - b.y), lc = Math.hypot(c.x - b.x, c.y - b.y), rr = Math.min(r, la / 2, lc / 2);
      var p1 = { x: b.x + (a.x - b.x) * rr / la, y: b.y + (a.y - b.y) * rr / la }, p2 = { x: b.x + (c.x - b.x) * rr / lc, y: b.y + (c.y - b.y) * rr / lc };
      if (i === 0) x.moveTo(p1.x, p1.y); else x.lineTo(p1.x, p1.y);
      x.quadraticCurveTo(b.x, b.y, p2.x, p2.y);
    }
    x.closePath();
  }
  function lerp(a, b, t) { return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }; }
  function draw(dt) {
    var x = ov.getContext("2d");
    x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, W, H);
    if (mode !== "live") {
      if (lockQuad && dim > 0) {
        x.fillStyle = "rgba(0,0,0," + (0.6 * dim) + ")"; x.beginPath(); x.rect(0, 0, W, H);
        roundPoly(x, lockQuad, 10); x.fill("evenodd");
      }
      return;
    }
    var want = tgt && performance.now() - lostAt < 0 ? 1 : tgt ? 1 : 0;
    alpha += Math.sign(want - alpha) * Math.min(Math.abs(want - alpha), dt / 0.15);
    if (alpha <= 0.001 || !cur) { if (!tgt) cur = null; return; }
    stepSpring(dt);
    // Corners tighten as it steadies: the outline starts a little wide and closes in.
    var cx = (cur[0].x + cur[1].x + cur[2].x + cur[3].x) / 4, cy = (cur[0].y + cur[1].y + cur[2].y + cur[3].y) / 4, grow = (1 - stab) * 8;
    var q = cur.map(function (p) { var dx = p.x - cx, dy = p.y - cy, l = Math.hypot(dx, dy) || 1; return { x: p.x + dx / l * grow, y: p.y + dy / l * grow }; });
    x.globalAlpha = alpha;
    roundPoly(x, q, 12);
    x.fillStyle = "rgba(" + BLUE + "," + (0.16 + 0.12 * stab) + ")"; x.fill();
    x.lineJoin = "round"; x.lineWidth = 1.5; x.strokeStyle = "rgba(" + BLUE + ",0.95)"; x.stroke();
    var ga = Math.max(0, (stab - 0.25) / 0.75) * 0.32;
    if (ga > 0) {
      x.save(); roundPoly(x, q, 12); x.clip();
      x.strokeStyle = "rgba(255,255,255," + ga + ")"; x.lineWidth = 1; x.beginPath();
      for (var i = 1; i < 6; i++) {
        var t = i / 6, a = lerp(q[0], q[1], t), b = lerp(q[3], q[2], t), c = lerp(q[0], q[3], t), d = lerp(q[1], q[2], t);
        x.moveTo(a.x, a.y); x.lineTo(b.x, b.y); x.moveTo(c.x, c.y); x.lineTo(d.x, d.y);
      }
      x.stroke(); x.restore();
    }
    x.globalAlpha = 1;
  }

  var thumb = el("sc-thumb");
  setStep(1);
  function setThumb(url) { thumb.style.backgroundImage = url ? "url(" + url + ")" : ""; thumb.classList.toggle("has", !!url); }
  imgFind(function () { return true; }).then(function (r) { setThumb(r && r.url); });
  thumb.addEventListener("click", function () { core.openChecks(); });
  // ---- Live loop
  var det = null, detKind = null, last = 0, rafId = 0, cardImg = null;
  var noCodeSince = 0, shutter = el("sc-shutter"), snap = el("sc-snap"), skip = el("sc-skip"), seen = {};
  snap.addEventListener("click", function () { if (mode === "product") takeProduct(null); else capture(null); });
  skip.addEventListener("click", function () { finishProduct(); });
  function ensureDet() {
    var live = alive && stream() && (compact || location.hash === "#verify");
    if (live && (!det || detKind !== Det())) {
      if (det) det.stop();
      detKind = Det(); det = detKind.create({ video: video, onUpdate: onUpdate }); det.start();
    } else if (!live && det) { det.stop(); det = null; }
  }
  function loop(t) {
    if (!alive) return;
    rafId = requestAnimationFrame(loop);
    var dt = Math.min(1 / 30, (t - (last || t)) / 1000); last = t;
    if (!W) resize();
    ensureDet(); pumpHint(t);
    if (mode === "live") {
      var bad = hintKey === "no-code" || hintKey === "not-a-slip" || hintKey === "searching";
      if (!bad) noCodeSince = 0; else if (!noCodeSince) noCodeSince = t;
      shutter.hidden = true; snap.hidden = !stream();
      if (calmUntil && t > calmUntil) { calmUntil = 0; setHint("searching"); }
    }
    draw(dt);
  }
  rafId = requestAnimationFrame(loop);

  function onUpdate(st) {
    var now = performance.now();
    if (st.payload) seen[st.payload] = now;
    if (mode !== "live") return;
    if (st.payload && st.phase === "locked" && done[st.payload]) { st.phase = "tracking"; if (det) det.reset(); }
    var vw = video.videoWidth, vh = video.videoHeight;
    if (st.quad && st.phase !== "searching") { tgt = toScreen(st.quad, vw, vh); stab = st.stable || 0; }
    else { if (tgt) lostAt = now; tgt = null; stab = 0; }
    if (!calmUntil) setHint(st.slipLike ? "tracking" : st.reason || st.phase);
    emit(st.phase === "locked" ? "locked" : st.phase, st.reason);
    if (st.phase === "locked") { likeSince = 0; return lock(st, false); }
    // A steady slip whose code will not read is captured after 1 s and checked from the print.
    if (st.slipLike && st.quad) { if (!likeSince) likeSince = now; else if (now - likeSince > 1000) { likeSince = 0; capture(st); } }
    else likeSince = 0;
  }
  var likeSince = 0, calmUntil = 0, capturing = false;
  // Freezes the frame at full resolution. A code that did not read live is tried again on the still, then on a 2x crop;
  // with none, the checks run from the printed details.
  function capture(st) {
    if (mode !== "live" || capturing || video.readyState < 2) return;
    capturing = true;
    var c = document.createElement("canvas"); c.width = video.videoWidth; c.height = video.videoHeight; c.getContext("2d").drawImage(video, 0, 0);
    var quad = st && st.quad ? st.quad : null;
    var D = Det(), one = function (img) { return D.fromImage ? Promise.resolve().then(function () { return D.fromImage(img); }).catch(function () { return {}; }) : Promise.resolve({}); };
    var hasCode = function (x) { return x && x.payload && Slip.parse(x.payload).slip; };
    one(c).then(function (a) {
      if (hasCode(a)) return a;
      var bx = quad ? quadBox(quad, c.width, c.height) : { x: c.width * 0.2, y: c.height * 0.2, w: c.width * 0.6, h: c.height * 0.6 };
      var u = document.createElement("canvas"); u.width = Math.round(bx.w * 2); u.height = Math.round(bx.h * 2);
      var ux = u.getContext("2d"); ux.imageSmoothingQuality = "high"; ux.drawImage(c, bx.x, bx.y, bx.w, bx.h, 0, 0, u.width, u.height);
      return one(u).then(function (b) { if (hasCode(b)) { a = a || {}; a.payload = b.payload; a.slip = true; } return a; });
    }).then(function (a) {
      capturing = false;
      if (mode !== "live") return;
      a = a || {};
      var out = { frame: c, quad: a.quad || quad, qr: a.payload && a.qr ? a.qr : null, payload: hasCode(a) ? a.payload : "" };
      lock(out, true, !out.payload);
    });
  }
  function quadBox(q, w, h) {
    var xs = q.map(function (p) { return p.x; }), ys = q.map(function (p) { return p.y; });
    var x0 = Math.max(0, Math.min.apply(null, xs)), y0 = Math.max(0, Math.min.apply(null, ys)), x1 = Math.min(w, Math.max.apply(null, xs)), y1 = Math.min(h, Math.max.apply(null, ys));
    return { x: x0, y: y0, w: Math.max(8, x1 - x0), h: Math.max(8, y1 - y0) };
  }
  // A slip already checked is not checked again until it has left the view for 1.5 s.
  var done = {};
  function left(p) { return now() - (seen[p] || 0) > 1500; }
  function now() { return performance.now(); }
  var sweepDone = setInterval(function () { Object.keys(done).forEach(function (p) { if (left(p)) delete done[p]; }); }, 500);

  // ---- Lock, flatten, check
  var qrOnCard = null, endAt = 0, s = null, v = null, sweepT0 = 0, sweepOn = false, revealed = false, flyTimer = 0;
  function lock(st, manual, fromPrint) {
    mode = "locked"; cam.classList.add("sc-locked"); setHint("locked"); hintWant = ""; shutter.hidden = true; bar.classList.add("hide");
    if (navigator.vibrate) try { navigator.vibrate(10); } catch (e) {}
    var fr = st.frame, vw = fr.width, vh = fr.height;
    var q = st.quad || [{ x: vw * 0.1, y: vh * 0.1 }, { x: vw * 0.9, y: vh * 0.1 }, { x: vw * 0.9, y: vh * 0.9 }, { x: vw * 0.1, y: vh * 0.9 }];
    var m = map(vw, vh), fx = freeze.getContext("2d");
    fx.setTransform(dpr, 0, 0, dpr, 0, 0); fx.drawImage(fr, m.x, m.y, vw * m.s, vh * m.s); freeze.hidden = false;
    lockQuad = toScreen(q, vw, vh); dim = 0;
    var t0 = performance.now();
    (function fade() { dim = Math.min(1, (performance.now() - t0) / 250); if (dim < 1 && mode !== "live") requestAnimationFrame(fade); })();
    cardImg = flatten(fr, q, 700);
    var un = unmap(q); qrOnCard = st.qr ? st.qr.map(function (p) { var r = un(p.x, p.y); return { x: r.u * cardImg.width, y: r.v * cardImg.height }; }) : null;
    cardc.width = cardImg.width; cardc.height = cardImg.height; cardc.getContext("2d").drawImage(cardImg, 0, 0);
    // Card: from the slip's place in the frozen frame to its own place, lifted.
    var bx = Math.min.apply(null, lockQuad.map(function (p) { return p.x; })), by = Math.min.apply(null, lockQuad.map(function (p) { return p.y; }));
    var bw = Math.max.apply(null, lockQuad.map(function (p) { return p.x; })) - bx, bh = Math.max.apply(null, lockQuad.map(function (p) { return p.y; })) - by;
    if (mirror) bx = W - bx - bw;
    var ar = cardImg.height / cardImg.width, fw = Math.min(W - 96, (H * 0.36) / ar, 320), fh = fw * ar;
    card.style.width = fw + "px"; card.style.height = fh + "px";
    stage.className = "sc-stage"; stage.hidden = false; el("sc-acts").innerHTML = ""; el("sc-rows").innerHTML = ""; el("sc-verdict").classList.remove("in");
    el("sc-sub").textContent = ""; el("sc-line").textContent = ""; card.style.transition = "none"; card.style.opacity = "1";
    var top = card.offsetTop, left0 = card.offsetLeft;
    if (RM.matches) { card.style.transform = "none"; card.style.opacity = "0"; void card.offsetWidth; card.style.transition = "opacity .2s linear"; card.style.opacity = "1"; }
    else {
      card.style.transform = "translate(" + (bx - left0) + "px," + (by - top) + "px) scale(" + (bw / fw) + "," + (bh / fh) + ")";
      void card.offsetWidth; card.style.transition = ""; card.style.transform = "none";
    }
    revealed = false; v = null; endAt = 0; sweepT0 = performance.now(); doing(); sweepOn = true; band.classList.add("on"); sweepFrame();
    var opts = { scanner: true, onDraw: onDraw, onSaved: onSaved, cardUrl: small(cardImg) };
    if (o.expected) { var eo = o.expected.orderId ? core.orderById(o.expected.orderId) : null; opts.ctx = eo && (eo.status === "open" || eo.status === "paid") ? eo : null; opts.expect = o.expected.amount != null ? Number(o.expected.amount) : opts.ctx ? opts.ctx.total : null; }
    if (compact) opts.allowSave = true;
    if (fromPrint) opts.fromPrint = true;
    emit("checking", null);
    fr.toBlob(function (bl) {
      if (!alive) return;
      s = core.run(manual ? st.payload || "" : st.payload, null, bl, !manual, false, opts);
      if (!s) { reset(); return; }
      if (st.payload) done[st.payload] = now();
      if (!compact) setThumb(opts.cardUrl);
    }, "image/jpeg", 0.9);
  }
  // Names the step that is running while the band sweeps.
  function doing() {
    var d = el("sc-doing"), w = v ? v.rows.filter(function (r) { return r.state == null && /Asking|Reading|Checking/.test(r.text || ""); }) : [];
    var t = revealed ? "" : !v ? "Reading the code" : w.length ? w.map(function (r) { return /^Bank/.test(r.label) ? "Asking the bank" : /look/.test(r.label) ? "Checking the look" : "Reading the slip"; })[0] : "";
    d.textContent = t;
  }
  function pending() { return !v || !v.final || v.kind === "wait"; }
  function sweepFrame() {
    if (!sweepOn) return;
    var e = performance.now() - sweepT0, ph = (e % 1100) / 1100;
    band.style.transform = "translateY(" + (ph * 350 - 100) + "%)";
    // The sweep ends at the end of a pass once every check has answered, never before one full pass.
    if (pending()) endAt = 0; else if (!endAt) endAt = Math.max(1100, Math.ceil(e / 1100) * 1100);
    if (endAt && e >= endAt) { sweepOn = false; band.classList.remove("on"); reveal(); return; }
    requestAnimationFrame(sweepFrame);
  }
  if (RM.matches) band.classList.add("rm");

  var RG = function (l) { return /^Order/.test(l) ? "till" : /^Slip code|reference|transfer|^Layout/i.test(l) ? "shield" : /used before|Same image/i.test(l) ? "check" : /^Bank|^Printed bank/.test(l) ? "bank" : /^Paid to|^Receiver/.test(l) ? "person" : /^Paid at|^Slip is from|^Old slip|^Time|^Printed time/.test(l) ? "clock" : /^Slip /.test(l) ? "receipt" : "info"; };
  var SPIN = '<svg class="sc-spin" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 3a9 9 0 1 1-9 9"/></svg>';
  function rowsHtml(rows) {
    return rows.map(function (x) {
      var wait = x.state == null && /Asking|Reading|Checking/.test(x.text || "");
      var st = x.state === "pass" ? ["pass", G("check", 18) + "Pass"] : x.state === "fail" ? ["fail", G("stop", 18) + "Fail"] : x.state === "warn" ? ["warn", G("warning", 18) + "Check"] : wait ? ["wait", SPIN] : ["none", esc(x.text || "")];
      return '<div class="sc-row ' + st[0] + '">' + G(RG(x.label), 18) + "<span>" + esc(x.label) + "</span><em>" + st[1] + "</em></div>";
    }).join("");
  }
  function onDraw(nv, ns) {
    if (ns !== s && s) return;
    if (nv.notSlip) { reset(); setHint("not-slip"); calmUntil = performance.now() + 2500; return; }
    v = nv; if (!(revealed && v.kind === "bad")) el("sc-rows").innerHTML = rowsHtml(v.rows);
    doing();
    if (revealed) paintVerdict();
  }
  var savedEntry = null;
  function onSaved(entry) {
    savedEntry = entry;
    if (s && s.logId) imgPatch(s.logId, { entryId: entry.id });
    if (s && s.logId && window.Sales) Sales.put(entry.id, { imageId: s.logId });
    if (compact && revealed && !o.product) result();
    if (wantFly) next();
  }
  function reveal() {
    if (!v) return;
    revealed = true; doing();
    if (s && s.logId) imgPut({ id: s.logId, entryId: s.entryId || null, time: new Date().toISOString(), url: s.cardUrl, kind: v.kind, title: v.title, rows: v.rows.map(function (r) { return { label: r.label, state: r.state, text: r.text || null }; }) });
    paintVerdict(); emit("verdict", null);
    if (compact) {
      if (v.kind === "bad" && navigator.vibrate) try { navigator.vibrate([60, 40, 60]); } catch (e) {}
      if (o.product && v.kind !== "bad" && v.amount != null) { wantFly = true; if (savedEntry) next(); return; }
      if (v.kind === "bad" || v.amount == null || savedEntry) result(); return;
    }
    if (v.kind === "bad") { if (navigator.vibrate) try { navigator.vibrate([60, 40, 60]); } catch (e) {} if (!RM.matches) { card.classList.remove("shake"); void card.offsetWidth; card.classList.add("shake"); } }
    if (v.kind === "good" && !core.offers(v, s).length) { clearTimeout(flyTimer); flyTimer = setTimeout(function () { wantFly = true; if (savedEntry) next(); }, 1200); }
  }
  // One headline and one sentence of evidence per red reason.
  function redWhy() {
    var t = (v.sub || "") + " " + v.rows.filter(function (r) { return r.state === "fail"; }).map(function (r) { return r.label; }).join(" ");
    var old = v.rows.filter(function (r) { return /^Old slip/.test(r.label); })[0];
    if (s && s.fx && s.fx.verdict === "fake") return ["This slip looks fake", (s.fx.flags || []).map(function (f) { return f.label + (f.detail ? ": " + f.detail : "") + "."; }).join(" "), false];
    if (/Already used|Used before/.test(t)) return ["Already used", v.sub, true];
    if (/different image|Same image/.test(t)) return ["Edited image", v.sub, true];
    if (/Slip says .* Bank says/.test(v.sub || "")) return ["Edited image", v.sub, false];
    if (/^Paid to /.test(v.sub || "")) return ["Paid to someone else", v.sub, false];
    if (/^Not a completed transfer/.test(v.sub || "")) return ["Not a completed transfer", v.sub, false];
    if (/^Old slip/.test(v.sub || "")) return ["Old slip", old ? old.label.replace(/^Old slip, /, "Paid ") + ". Too old to accept." : "Too old to accept.", false];
    if (/Bank shows|Slip says|^Order|expected/.test(v.sub || "")) return ["Wrong amount", v.sub, false];
    if (/Printed (reference|bank|time)/.test(t)) return ["Edited image", v.sub, true];
    if (/^Not a slip/.test(v.sub || "")) return ["Fake slip", "No slip code on this image.", false];
    return ["Fake slip", /checksum|broken|Checksum/i.test(v.sub || "") ? "The slip code has been changed." : v.sub, true];
  }
  function markCard(on) {
    var x = cardc.getContext("2d"); x.drawImage(cardImg, 0, 0);
    if (!on || !qrOnCard) return;
    var pad = cardImg.width * 0.025, xs = qrOnCard.map(function (p) { return p.x; }), ys = qrOnCard.map(function (p) { return p.y; });
    var l = Math.min.apply(null, xs) - pad, t = Math.min.apply(null, ys) - pad, r = Math.max.apply(null, xs) + pad, b = Math.max.apply(null, ys) + pad;
    x.lineWidth = Math.max(4, cardImg.width * 0.012); x.strokeStyle = "#ff4a3d"; x.lineJoin = "round";
    x.beginPath(); if (x.roundRect) x.roundRect(l, t, r - l, b - t, 12); else x.rect(l, t, r - l, b - t); x.stroke();
  }
  function paintVerdict() {
    var k = v.kind;
    if (k === "bad") {
      var why = redWhy(); stage.className = "sc-stage bad";
      el("sc-vg").innerHTML = G("stop", 64); el("sc-vt").textContent = why[0]; el("sc-va").textContent = v.amount != null ? baht(v.amount) : "";
      el("sc-verdict").classList.add("in"); el("sc-sub").textContent = why[1] || ""; el("sc-line").textContent = "Do not hand over goods";
      el("sc-rows").innerHTML = rowsHtml(v.rows.filter(function (r) { return r.state === "fail"; }));
      markCard(why[2]);
      el("sc-acts").innerHTML = compact ? "" : '<button class="sc-act light" type="button" data-a="again">' + G("verify") + "Scan another</button>";
      return;
    }
    stage.className = "sc-stage " + k;
    el("sc-vg").innerHTML = G(k === "good" ? "tick" : k === "warn" ? "pause" : "stop", 44);
    el("sc-vt").textContent = k === "bad" ? "Stop" : v.title;
    el("sc-va").textContent = v.amount != null ? baht(v.amount) : "";
    el("sc-verdict").classList.add("in");
    el("sc-sub").textContent = k === "bad" ? (v.extra || "Do not hand over goods") + ". " + (v.sub || "") : k === "warn" ? v.sub : v.extra || "";
    el("sc-line").textContent = s && s.order ? "Order #" + s.order.n + ", " + baht(s.order.total) : v.orderLine || "";
    var acts = "", offers = core.offers(v, s);
    acts += offers.map(function (o) { return '<button class="sc-act" type="button" data-oid="' + o.id + '">' + G("receipt") + "<span>Attach to order #" + o.n + (o.status === "paid" ? ", not checked" : "") + "</span></button>"; }).join("");
    if (k === "warn" && !s.saved) acts += '<div class="sc-two"><button class="sc-act" type="button" data-a="discard">' + G("trash") + 'Discard</button><button class="sc-act pri" type="button" data-a="save">' + G("ledger") + "Save as not confirmed</button></div>";
    else if (k === "good" && offers.length) acts += '<button class="sc-act pri" type="button" data-a="go">' + G("ledger") + "Save to Ledger</button>";
    else if (k === "bad") acts += '<button class="sc-act pri" type="button" data-a="again">' + G("verify") + "Scan another</button>";
    el("sc-acts").innerHTML = compact ? "" : acts;
  }
  var wantFly = false, told = null, productId = null;
  function result() {
    if (!o.onResult || !v || !s || told === s) return;
    told = s;
    var f = v.rows.filter(function (r) { return r.state === "fail"; })[0];
    o.onResult({ verdict: v.kind === "good" ? "green" : v.kind === "warn" ? "amber" : "red", entry: savedEntry || null, reason: v.kind === "good" ? v.extra : v.kind === "bad" ? redWhy()[0] : "Not confirmed",
      rows: v.rows.map(function (r) { return { label: r.label, state: r.state }; }), imageId: s.logId || null, productImageId: productId || null });
  }
  el("sc-acts").addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b || !s) return;
    var oid = b.getAttribute("data-oid"), a = b.getAttribute("data-a");
    if (oid) { core.attachTo(s, oid); return; }
    if (a === "again") reset();
    else if (a === "discard") { core.discard(s); reset(); }
    else if (a === "save") { wantFly = true; el("sc-acts").innerHTML = ""; core.commit(s); if (v.amount == null) setTimeout(reset, 600); }
    else if (a === "go") { wantFly = true; el("sc-acts").innerHTML = ""; if (savedEntry) next(); }
  });

  // ---- Step two: a photo of what was sold. The slip card flies to the corner thumbnail first.
  var productOn = !compact || !!o.product, pm = null, entryKeep = null, logKeep = null;
  function setStep(n) { stepEl.hidden = compact && !o.product; stepEl.innerHTML = G(n === 2 ? "dish" : "receipt", 18) + "<span>" + (n === 2 ? "Scan what was sold" : "Scan payment slip") + '</span><i class="' + (n === 1 ? "on" : "") + '"></i><i class="' + (n === 2 ? "on" : "") + '"></i>'; }
  function toThumb(elx, done) {
    var r = elx.getBoundingClientRect(), tr = thumb.getBoundingClientRect();
    if (RM.matches || !tr.width) { elx.style.transition = "opacity .2s linear"; elx.style.opacity = "0"; setTimeout(done, 200); return; }
    var sc = tr.width / r.width, sy = tr.height / r.height, k = Math.max(sc, sy);
    var dx = tr.left + tr.width / 2 - (r.left + r.width * k / 2), dy = tr.top + tr.height / 2 - (r.top + r.height * k / 2);
    elx.style.transition = ""; elx.style.transform = "translate(" + dx + "px," + dy + "px) scale(" + k + ")"; elx.style.opacity = "0.4";
    setTimeout(done, 480);
  }
  function next() {
    if (!savedEntry || mode === "flying" || mode === "product") return;
    wantFly = false;
    if (!productOn) return fly();
    mode = "product"; cam.classList.add("sc-product"); entryKeep = savedEntry; logKeep = s && s.logId; productId = null;
    bar.classList.remove("hide"); thumb.hidden = false;
    el("sc-body").style.opacity = "0"; el("sc-acts").style.opacity = "0";
    toThumb(card, function () {
      if (mode !== "product") return;
      setThumb(s && s.cardUrl); thumb.classList.add("stack");
      stage.hidden = true; freeze.hidden = true; lockQuad = null; dim = 0; cam.classList.remove("sc-locked");
      setStep(2); setHint("locked"); hintWant = ""; snap.hidden = false; skip.hidden = false; shutter.hidden = true; chip.hidden = true;
      emit("product", null);
      if (window.ProductMatch && ProductMatch.watch) {
        try { pm = ProductMatch.watch(video, { menu: window.Menu ? Menu.get() : [], onUpdate: function (u) { if (mode === "product" && u && u.phase === "matched") takeProduct(u); } }); } catch (e) { pm = null; }
      }
    });
  }
  function takeProduct(match) {
    if (mode !== "product" || video.readyState < 2) return;
    mode = "product-shot"; if (pm) { try { pm.stop(); } catch (e) {} pm = null; }
    snap.hidden = true;
    var c = document.createElement("canvas"); c.width = video.videoWidth; c.height = video.videoHeight; c.getContext("2d").drawImage(video, 0, 0);
    var m = map(c.width, c.height), fx = freeze.getContext("2d");
    fx.setTransform(dpr, 0, 0, dpr, 0, 0); fx.clearRect(0, 0, W, H); fx.drawImage(c, m.x, m.y, c.width * m.s, c.height * m.s); freeze.hidden = false;
    if (navigator.vibrate) try { navigator.vibrate(10); } catch (e) {}
    var url = small(c), id = "p" + (logKeep || Date.now().toString(36));
    productId = id;
    imgPut({ id: id, entryId: entryKeep && entryKeep.id, time: new Date().toISOString(), url: url, product: true });
    var meta = { productImageId: id };
    if (match && match.name) { meta.productItemId = match.itemId || null; meta.productName = match.name; chip.innerHTML = G("dish", 18) + "<span>" + esc(match.name) + "</span>"; chip.hidden = false; }
    if (entryKeep && window.Sales) Sales.put(entryKeep.id, meta);
    // A manual shot is named in the background; nothing waits for it.
    if (!match && window.ProductMatch && ProductMatch.fromImage) {
      var eid = entryKeep && entryKeep.id;
      Promise.resolve().then(function () { return ProductMatch.fromImage(c, window.Menu ? Menu.get() : []); }).then(function (r) {
        if (r && r.isProduct !== false && r.name && eid && window.Sales) Sales.put(eid, { productItemId: r.itemId || null, productName: r.name });
      }).catch(function () {});
    }
    var fl = document.createElement("canvas"); fl.className = "sc-fly"; fl.width = freeze.width; fl.height = freeze.height;
    fl.getContext("2d").drawImage(freeze, 0, 0); cam.appendChild(fl);
    freeze.hidden = true;
    setTimeout(function () {
      toThumb(fl, function () { setThumb(url); fl.remove(); setTimeout(finishProduct, match ? 500 : 0); });
    }, match ? 450 : 120);
  }
  function finishProduct() {
    if (mode !== "product" && mode !== "product-shot") return;
    if (pm) { try { pm.stop(); } catch (e) {} pm = null; }
    snap.hidden = true; skip.hidden = true; chip.hidden = true; setStep(1);
    if (compact) { mode = "done"; result(); return; }
    var id = entryKeep && entryKeep.id, tab = document.querySelector('nav.tabs a[data-tab="ledger"]');
    if (tab) { tab.classList.remove("sc-pulse"); void tab.offsetWidth; tab.classList.add("sc-pulse"); }
    mode = "flying";
    setTimeout(function () { reset(); location.hash = "#ledger"; if (id) highlight(id); }, RM.matches ? 0 : 180);
  }

  // ---- Green (or saved amber) with no product step: the card flies to the Ledger tab, the tab pulses, the new row is highlighted.
  function fly() {
    if (!savedEntry || mode === "flying") return;
    mode = "flying"; wantFly = false;
    var id = savedEntry.id, tab = document.querySelector('nav.tabs a[data-tab="ledger"]'), ic = tab && (tab.querySelector(".glyph") || tab);
    var r = card.getBoundingClientRect(), tr = ic ? ic.getBoundingClientRect() : { left: W / 2, top: H, width: 0, height: 0 };
    var done2 = function () {
      if (tab) { tab.classList.remove("sc-pulse"); void tab.offsetWidth; tab.classList.add("sc-pulse"); }
      setTimeout(function () { reset(); location.hash = "#ledger"; highlight(id); }, RM.matches ? 0 : 180);
    };
    if (RM.matches) { card.style.transition = "opacity .2s linear"; card.style.opacity = "0"; setTimeout(done2, 200); return; }
    var sc = Math.max(0.06, 28 / r.width), dx = tr.left + tr.width / 2 - (r.left + r.width * sc / 2), dy = tr.top + tr.height / 2 - (r.top + r.height * sc / 2);
    el("sc-body").style.opacity = "0"; el("sc-acts").style.opacity = "0";
    card.style.transition = ""; card.style.transform = "translate(" + dx + "px," + dy + "px) scale(" + sc + ")"; card.style.opacity = "0.2";
    setTimeout(done2, 520);
  }
  function highlight(id) {
    var go = function (n) {
      var row = document.querySelector('#l-list [data-eid="' + id + '"]');
      if (!row) { if (n < 10) setTimeout(function () { go(n + 1); }, 100); return; }
      row.classList.add("sc-hl"); row.scrollIntoView({ block: "center", behavior: RM.matches ? "auto" : "smooth" });
      setTimeout(function () { row.classList.remove("sc-hl"); }, 2000);
    };
    go(0);
  }

  function reset() {
    clearTimeout(flyTimer); sweepOn = false; band.classList.remove("on");
    if (s) core.finish(s);
    if (pm) { try { pm.stop(); } catch (e) {} pm = null; }
    snap.hidden = true; skip.hidden = true; chip.hidden = true; thumb.classList.remove("stack"); cam.classList.remove("sc-product"); if (compact) thumb.hidden = true; setStep(1);
    s = null; v = null; savedEntry = null; wantFly = false; revealed = false; productId = null;
    stage.hidden = true; stage.className = "sc-stage"; freeze.hidden = true; lockQuad = null; dim = 0; cur = null; tgt = null; alpha = 0;
    card.classList.remove("shake"); card.style.transform = ""; card.style.opacity = ""; el("sc-body").style.opacity = ""; el("sc-acts").style.opacity = "";
    bar.classList.remove("hide"); cam.classList.remove("sc-locked"); mode = "live"; setHint("searching"); noCodeSince = 0; told = null; emit("searching", null);
    if (det) det.reset();
  }

  // ---- Manual fallback: never green by itself; the frame goes through the same checks.
  shutter.addEventListener("click", function () { capture(null); });

  // ---- Close returns to where Verify was opened from; leaving the tab resets the scanner.
  var from = "#till";
  window.addEventListener("hashchange", function (e) {
    var old = e.oldURL ? e.oldURL.split("#")[1] : null;
    if (location.hash === "#verify" && old && old !== "verify") from = "#" + old;
    if (compact) return;
    if (location.hash !== "#verify" && mode !== "flying") reset();
    if (location.hash === "#verify") resize();
  });
  closeBtn.addEventListener("click", function () { reset(); location.hash = from; });
    return {
      reset: reset,
      stop: function () { alive = false; cancelAnimationFrame(rafId); clearInterval(sweepDone); if (det) det.stop(); det = null; if (own) own.getTracks().forEach(function (t) { t.stop(); }); own = null;
        if (!useCore) video.remove(); if (pm) { try { pm.stop(); } catch (e) {} } [freeze, ov, hintEl, closeBtn, bar, stage, stepEl, chip].forEach(function (x) { x.remove(); }); cam.classList.remove("sc", "sc-compact", "sc-mirror", "sc-steps", "sc-locked"); },
      state: function () { return { mode: mode, hint: hintNow, revealed: revealed, kind: v && v.kind }; }
    };
  }
  window.SlipScanner = {
    mount: mount,
    image: function (id) { return imgFind(function (r) { return r.id === id; }).then(function (r) { if (!r) return null; return fetch(r.url).then(function (x) { return x.blob(); }).then(function (b) { return URL.createObjectURL(b); }); }); },
    StandIn: StandIn, flatten: flatten
  };
  window.Scanner = window.SlipScanner.verify = mount(document.getElementById("cam"), { compact: false });
})();
