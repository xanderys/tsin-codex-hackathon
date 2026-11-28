// Judges whether a slip image looks like a genuine Thai bank slip: pixels in the browser, then the model's eye (/api/read kind "forensic").
// SlipForensics.check(canvasOrBlob, {slip, payload, source}) -> {verdict, score, flags, checked}; score 1 looks genuine, 0 looks fake.
// A named File counts as a chosen photo, a canvas or plain Blob as a camera frame, unless source says otherwise. Never throws, never blocks a sale.
(function (root) {
  "use strict";

  // Every threshold in one place. cam = camera frame (moire, glare, skew), file = chosen photo or screenshot.
  var T = {
    totalMs: 5900, modelMs: 5500, modelSide: 1024, // whole check, model call, image sent
    side: 900, block: 12,               // pixel work size, block size in px
    lowGrad: 12, edgeGrad: 60,          // gradient below = background, above = text stroke
    flat: 1.5, pct: 0.12,               // block gradient (12th percentile) at or below this = smooth
    plainPage: 0.85,                    // share of smooth blocks that makes a plain page
    patchRatio: { file: 3, cam: 5 },    // surrounding noise / patch noise: amber at this
    patchRed: { file: 5, cam: Infinity },// ... red at this
    patchArea: [4, 0.06],               // patch size: at least 4 blocks, at most 6% of the slip
    qrLike: 0.3,                        // a cluster this dense with strokes is a code, not text
    tint: { amber: 4, red: 10 },        // background colour step behind text on a flat slip (RGB distance), files only
    coloured: 0.03,                     // share of tinted pixels needed to judge brand colour
    brand: { file: [0.15, 0.05], cam: [0.06, -1] },  // share of tint in the bank's hues: amber below [0], red below [1]
    photo: { amber: 0.3, red: 0.15 },   // share of the 3 commonest colours: a slip is mostly its background
    tall: 0.9,                          // file height / width below this = not slip-shaped
    // Model: template and data judgements flagged real slips in tests, so only a near-zero template match counts.
    model: { redTemplate: 0.15, ignore: ["template_mismatch", "data_inconsistent"] },
    refDate: { days: 1, minutes: 10 },  // reference date or time this far from the printed one = red
    verdict: { anyRed: "fake", sameTopicBothLayers: "fake", ambersBothLayers: "suspect", ambers: 3, sameFieldModel: "suspect" },
    weight: { red: 0.6, amber: 0.25 }
  };
  // Brand hues (degrees) of each bank's slip, keyed by the slip code's sending bank.
  var BANK = {
    "002": { app: "Bangkok Bank", hue: [[195, 240]] },
    // K PLUS: digits 4-6 of the transaction ID are the day of the year and 7-10 the time (HHMM), checked on a real slip.
    "004": { app: "K PLUS", hue: [[120, 190]], qr: "bottom-right", dateBox: [0, 0.03, 0.6, 0.14], ref: /^\d{3}(\d{3})(\d{2})(\d{2})\d{2}[A-Z]{3}\d{4,6}$/ },
    "006": { app: "Krungthai NEXT", hue: [[180, 215]] },
    "011": { app: "ttb touch", hue: [[200, 240], [15, 40]] },
    "014": { app: "SCB EASY", hue: [[250, 300]] },
    "025": { app: "Krungsri", hue: [[35, 60]] },
    "030": { app: "MyMo", hue: [[310, 350]] }
  };
  var DEMO_REF = /^20261128000000000\d\d$/; // ui/demo slips are fictional, so bank look is not judged
  var LABEL = {
    patch: "Part of the slip looks pasted in", tint: "Part of the slip looks pasted in",
    brand: function (b) { return "This does not look like a " + b + " slip"; }, photo: "This is not a payment slip", shape: "This is not shaped like a slip",
    qr: function (b) { return "The slip code is not where " + b + " puts it"; },
    not_a_slip: "This is not a payment slip", garbled_text: "The writing is garbled", ai_generated: "This looks made by AI",
    data_inconsistent: "The details do not add up", template_mismatch: function (b) { return b ? "This does not look like a " + b + " slip" : "This does not look like a bank slip"; },
    pasted_text: { amount: "The amount looks pasted in", name: "The name looks retyped", date: "The date looks changed", reference: "The reference looks edited", _: "Some writing looks pasted in" },
    font_mismatch: { amount: "The amount is in a different font", name: "The name is in a different font", date: "The date looks changed", _: "The lettering does not match" },
    datepatch: "The date looks changed", refdate: "The date on the slip does not match its reference", reftime: "The time on the slip does not match its reference"
  };
  var TOPIC = { patch: "paste", tint: "paste", pasted_text: "paste", font_mismatch: "paste", brand: "template", qr: "template", shape: "template",
    template_mismatch: "template", photo: "notslip", not_a_slip: "notslip", datepatch: "date", refdate: "date", reftime: "date", ai_generated: "ai", garbled_text: "ai", data_inconsistent: "data" };

  function draw(src, w, h, side) {
    var k = Math.min(1, side / Math.max(w, h)), c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
    var x = c.getContext("2d", { willReadFrequently: true }); x.drawImage(src, 0, 0, c.width, c.height);
    return c;
  }
  function load(input) {
    if (input instanceof Blob) return createImageBitmap(input).then(function (b) { return { img: b, w: b.width, h: b.height }; });
    var w = input.naturalWidth || input.videoWidth || input.width, h = input.naturalHeight || input.videoHeight || input.height;
    return Promise.resolve({ img: input, w: w, h: h });
  }

  // ---- Pixel layer
  function pixels(c, ctx) {
    var W = c.width, H = c.height, d = c.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, W, H).data;
    var cam = ctx.source === "camera", mode = cam ? "cam" : "file", flags = [], checked = [];
    var g = new Float32Array(W * H), i, x, y;
    for (i = 0; i < W * H; i++) g[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];

    // Colour census: commonest colours and brand hue share.
    var bins = new Uint32Array(4096), hueW = new Float32Array(360), tinted = 0, n = 0;
    for (y = 0; y < H; y += 2) for (x = 0; x < W; x += 2) {
      i = (y * W + x) * 4; var r = d[i], gg = d[i + 1], b = d[i + 2];
      bins[(r >> 4) << 8 | (gg >> 4) << 4 | b >> 4]++; n++;
      var mx = Math.max(r, gg, b), mn = Math.min(r, gg, b), ch = mx - mn;
      if (ch >= 14 && mx > 60) {
        var hh = mx === r ? ((gg - b) / ch + 6) % 6 : mx === gg ? (b - r) / ch + 2 : (r - gg) / ch + 4;
        hueW[Math.floor(hh * 60) % 360] += ch; tinted++;
      }
    }
    var top = Array.prototype.slice.call(bins).sort(function (a, b) { return b - a; });
    var top3 = (top[0] + top[1] + top[2]) / n;
    var photoSev = top3 < T.photo.red && !cam ? "red" : top3 < T.photo.amber ? "amber" : null;
    if (photoSev) flags.push({ id: "photo", layer: "pixel", severity: photoSev, detail: "Colours spread like a photo, not a slip (" + Math.round(top3 * 100) + "% in the main colours)" });
    checked.push({ label: "Looks like a slip, not a photo", pass: !photoSev });

    if (!cam && H / W < T.tall) { flags.push({ id: "shape", layer: "pixel", severity: "amber", detail: "Wider than tall" }); }
    if (!cam) checked.push({ label: "Slip shape", pass: H / W >= T.tall });

    var bank = ctx.bank && BANK[ctx.bank];
    if (bank && !ctx.demo) {
      var tot = 0, inb = 0;
      for (var hu = 0; hu < 360; hu++) { tot += hueW[hu]; if (bank.hue.some(function (w) { return hu >= w[0] && hu <= w[1]; })) inb += hueW[hu]; }
      if (tinted / n >= T.coloured) {
        var share = inb / tot, lim = T.brand[mode], sev = share < lim[1] ? "red" : share < lim[0] ? "amber" : null;
        if (sev) flags.push({ id: "brand", layer: "pixel", severity: sev, detail: "Only " + Math.round(share * 100) + "% of the colour is " + bank.app + "'s", app: bank.app });
        checked.push({ label: bank.app + " colours", pass: !sev });
      } else if (!cam) {
        flags.push({ id: "brand", layer: "pixel", severity: "amber", detail: "No " + bank.app + " colours at all", app: bank.app });
        checked.push({ label: bank.app + " colours", pass: false });
      }
    }

    // Code position, where the bank always prints it in one place.
    var qr = null;
    if (typeof root.jsQR === "function") {
      try { var q = root.jsQR(d, W, H, { inversionAttempts: "dontInvert" }); if (q) qr = q.location; } catch (e) { qr = null; }
    }
    if (qr && bank && bank.qr && !ctx.demo && !cam) {
      var cx = (qr.topLeftCorner.x + qr.bottomRightCorner.x) / 2 / W, cy = (qr.topLeftCorner.y + qr.bottomRightCorner.y) / 2 / H, okq = cx > 0.5 && cy > 0.5;
      if (!okq) flags.push({ id: "qr", layer: "pixel", severity: "amber", detail: "Code is not at the bottom right", app: bank.app });
      checked.push({ label: "Slip code in " + bank.app + "'s place", pass: okq });
    }

    // Blocks: background noise, background colour, stroke density.
    var B = T.block, bw = Math.floor(W / B), bh = Math.floor(H / B), nb = bw * bh;
    // Page colour: the commonest colour bin, refined to its mean.
    var topBin = 0; for (i = 1; i < 4096; i++) if (bins[i] > bins[topBin]) topBin = i;
    var pr = 0, pg = 0, pb = 0, pc = 0;
    for (i = 0; i < W * H; i += 3) if (((d[i * 4] >> 4) << 8 | (d[i * 4 + 1] >> 4) << 4 | d[i * 4 + 2] >> 4) === topBin) { pr += d[i * 4]; pg += d[i * 4 + 1]; pb += d[i * 4 + 2]; pc++; }
    var bgCol = [pr / pc, pg / pc, pb / pc];
    // noise = low-percentile gradient (the printed pattern, read between strokes); col = page colour behind text.
    var noise = new Float32Array(nb), edge = new Float32Array(nb), col = new Float32Array(nb * 3), hasCol = new Uint8Array(nb), gl = [];
    for (var by = 0; by < bh; by++) for (var bx = 0; bx < bw; bx++) {
      var k = by * bw + bx, cl = 0, ce = 0, sr = 0, sg = 0, sb = 0; gl.length = 0;
      for (y = by * B; y < by * B + B; y++) for (x = bx * B; x < bx * B + B; x++) {
        if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1) continue;
        var p = y * W + x, gr = Math.abs(g[p + 1] - g[p - 1]) + Math.abs(g[p + W] - g[p - W]);
        gl.push(gr); if (gr > T.edgeGrad) ce++;
        if (gr < T.lowGrad) {
          var dr = d[p * 4] - bgCol[0], dg = d[p * 4 + 1] - bgCol[1], db = d[p * 4 + 2] - bgCol[2];
          if (dr * dr + dg * dg + db * db < 1600) { cl++; sr += d[p * 4]; sg += d[p * 4 + 1]; sb += d[p * 4 + 2]; }
        }
      }
      gl.sort(function (a1, b1) { return a1 - b1; });
      noise[k] = gl.length ? gl[Math.floor(gl.length * T.pct)] : 0; edge[k] = ce / (B * B); hasCol[k] = cl >= 12 ? 1 : 0;
      col[k * 3] = cl ? sr / cl : 0; col[k * 3 + 1] = cl ? sg / cl : 0; col[k * 3 + 2] = cl ? sb / cl : 0;
    }
    var flatShare = 0; for (k = 0; k < nb; k++) if (noise[k] <= T.flat) flatShare++;
    flatShare /= nb;
    var qrBox = qr ? [Math.min(qr.topLeftCorner.x, qr.bottomLeftCorner.x) / B - 2, Math.min(qr.topLeftCorner.y, qr.topRightCorner.y) / B - 2,
      Math.max(qr.topRightCorner.x, qr.bottomRightCorner.x) / B + 2, Math.max(qr.bottomLeftCorner.y, qr.bottomRightCorner.y) / B + 2] : null;
    var dist = function (k2) { var a = col[k2 * 3] - bgCol[0], b2 = col[k2 * 3 + 1] - bgCol[1], c3 = col[k2 * 3 + 2] - bgCol[2]; return Math.sqrt(a * a + b2 * b2 + c3 * c3); };
    var mean = function (arr, f) { return arr.reduce(function (s1, v) { return s1 + f(v); }, 0) / arr.length; };

    // Rectangles of odd blocks that hold text, sit inside the slip, and differ from the ring around them.
    function patches(odd, score) {
      var seen = new Uint8Array(nb), best = null;
      for (var k1 = 0; k1 < nb; k1++) {
        if (!odd[k1] || seen[k1]) continue;
        var stack = [k1], cells = []; seen[k1] = 1;
        while (stack.length) {
          var c0 = stack.pop(); cells.push(c0);
          var cx0 = c0 % bw, cy0 = (c0 / bw) | 0;
          [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (s) {
            var nx = cx0 + s[0], ny = cy0 + s[1], nk = ny * bw + nx;
            if (nx >= 0 && ny >= 0 && nx < bw && ny < bh && odd[nk] && !seen[nk]) { seen[nk] = 1; stack.push(nk); }
          });
        }
        var x0 = bw, y0 = bh, x1 = 0, y1 = 0;
        cells.forEach(function (c1) { var a = c1 % bw, b3 = (c1 / bw) | 0; x0 = Math.min(x0, a); x1 = Math.max(x1, a); y0 = Math.min(y0, b3); y1 = Math.max(y1, b3); });
        var area = (x1 - x0 + 1) * (y1 - y0 + 1), ed = mean(cells, function (c1) { return edge[c1]; });
        if (cells.length < T.patchArea[0] || cells.length > T.patchArea[1] * nb) continue;
        if (x0 === 0 || y0 === 0 || x1 === bw - 1 || y1 === bh - 1) continue;          // bands at the edge are the template
        if (cells.length / area < 0.8) continue;                                           // a patch is a rectangle
        if (!odd[y0 * bw + x0] || !odd[y0 * bw + x1] || !odd[y1 * bw + x0] || !odd[y1 * bw + x1]) continue; // logos are round
        if (ed > T.qrLike || ed < 0.02) continue;                                        // holds text, not a code
        if (qrBox && x1 >= qrBox[0] && x0 <= qrBox[2] && y1 >= qrBox[1] && y0 <= qrBox[3]) continue;
        var ring = [], rx, ry;
        for (rx = x0 - 1; rx <= x1 + 1; rx++) ring.push((y0 - 1) * bw + rx, (y1 + 1) * bw + rx);
        for (ry = y0; ry <= y1; ry++) ring.push(ry * bw + x0 - 1, ry * bw + x1 + 1);
        if (ring.filter(function (r1) { return !odd[r1]; }).length / ring.length < 0.7) continue;
        var sc = score(cells, ring);
        if (sc && (!best || sc > best.score)) best = { score: sc, box: [x0 * B / W, y0 * B / H, (x1 + 1) * B / W, (y1 + 1) * B / H] };
      }
      return best;
    }
    // A smooth patch inside a printed pattern.
    var oddA = new Uint8Array(nb); for (k = 0; k < nb; k++) oddA[k] = noise[k] <= T.flat ? 1 : 0;
    var best = patches(oddA, function (cells, ring) {
      var rn = ring.map(function (r1) { return noise[r1]; }).sort(function (a1, b1) { return a1 - b1; })[ring.length >> 1];
      var r2 = rn / Math.max(T.flat / 2, mean(cells, function (c1) { return noise[c1]; }));
      return r2 >= T.patchRatio[mode] ? r2 : 0;
    }), kind = "patch";
    // A tinted box behind text on a plain page (files only; light falls unevenly on camera frames).
    if (!best && !cam && flatShare >= T.plainPage) {
      var oddB = new Uint8Array(nb); for (k = 0; k < nb; k++) oddB[k] = hasCol[k] && dist(k) >= T.tint.amber ? 1 : 0;
      best = patches(oddB, function (cells) { return mean(cells, dist); }); kind = "tint";
    }
    if (best && bank && bank.dateBox && !ctx.demo) {
      var db2 = bank.dateBox, bb = best.box;
      if (bb[0] < db2[2] && bb[2] > db2[0] && bb[1] < db2[3] && bb[3] > db2[1]) kind = kind === "patch" ? "datepatch" : "datetint";
    }
    if (best) {
      var red = /patch/.test(kind) ? best.score >= T.patchRed[mode] : best.score >= T.tint.red;
      flags.push({ id: kind === "datetint" ? "datepatch" : kind, layer: "pixel", severity: red ? "red" : "amber", box: best.box,
        detail: /patch/.test(kind) ? "A smooth patch sits in the printed pattern (" + best.score.toFixed(1) + "x smoother)" : "Background colour changes behind some text" });
    }
    checked.push({ label: "No pasted patches", pass: !best });
    return { flags: flags, checked: checked, stats: { top3: top3, flatShare: flatShare, tinted: tinted / n, qr: !!qr, grid: ctx.debug ? { bw: bw, bh: bh, noise: Array.from(noise), edge: Array.from(edge) } : undefined } };
  }

  // ---- Model layer
  function model(c, ctx) {
    var b64 = c.toDataURL("image/jpeg", 0.85).split(",")[1];
    var ctl = typeof AbortController === "function" ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctl) ctl.abort(); }, T.modelMs);
    return fetch("/api/read", { method: "POST", headers: { "content-type": "application/json" }, signal: ctl ? ctl.signal : undefined,
      body: JSON.stringify({ kind: "forensic", image: b64, mediaType: "image/jpeg", bank: ctx.bank && BANK[ctx.bank] ? BANK[ctx.bank].app : ctx.bankName || null }) })
      .then(function (r) { if (!r.ok) throw new Error("model " + r.status); return r.json(); })
      .then(function (j) {
        clearTimeout(timer);
        var app = ctx.bank && BANK[ctx.bank] ? BANK[ctx.bank].app : null, flags = [], tm = typeof j.templateMatch === "number" ? j.templateMatch : null;
        (j.flags || []).forEach(function (f) {
          if (T.model.ignore.indexOf(f.id) >= 0 || (ctx.demo && /ai_generated|font_mismatch|not_a_slip/.test(f.id))) return;
          // With a valid slip code read, "not a slip" is a doubt, not a verdict.
          var sev = f.id === "garbled_text" || (f.id === "not_a_slip" && !ctx.codeOk) ? "red" : "amber";
          flags.push({ id: f.id, layer: "model", severity: sev, field: f.field || null, detail: f.detail || "", app: app });
        });
        if (!ctx.demo && app && tm != null && tm < T.model.redTemplate)
          flags.push({ id: "template_mismatch", layer: "model", severity: "red", detail: "Template match " + Math.round(tm * 100) + "%", app: app });
        return { flags: flags, checked: [{ label: "Model: looks like a real slip", pass: !flags.length }], templateMatch: tm, date: j.date || null, time: j.time || null };
      }, function (e) { clearTimeout(timer); throw e; });
  }

  // Where the bank's reference carries the date and time, they must agree with the printed ones.
  function refCheck(ctx, slip, mm, payload) {
    var bank = ctx.bank && BANK[ctx.bank];
    if (!bank || !bank.ref || ctx.demo) return null;
    var ref = [payload && payload.ref, slip && slip.reference].map(function (r) { return String(r || "").toUpperCase().replace(/[^0-9A-Z]/g, ""); })
      .filter(function (r) { return bank.ref.test(r); })[0];
    var date = (slip && /^\d{4}-\d{2}-\d{2}$/.test(slip.date || "") && slip.date) || mm.date, time = (slip && /^\d{2}:\d{2}$/.test(slip.time || "") && slip.time) || mm.time;
    if (!ref || !date) return null;
    var m = bank.ref.exec(ref), doy = +m[1], hh = +m[2], mi = +m[3];
    if (doy < 1 || doy > 366 || hh > 23 || mi > 59) return null;
    var dd = date.split("-").map(Number), printed = Math.round((Date.UTC(dd[0], dd[1] - 1, dd[2]) - Date.UTC(dd[0], 0, 0)) / 864e5);
    var gap = Math.abs(printed - doy); gap = Math.min(gap, 365 - gap);
    var flags = [];
    if (gap > T.refDate.days) flags.push({ id: "refdate", layer: "reference", severity: "red", detail: "Printed " + date + ", reference says day " + doy + " of the year" });
    else if (time && gap === 0) {
      var tp = time.split(":").map(Number), dm = Math.abs(tp[0] * 60 + tp[1] - (hh * 60 + mi));
      if (Math.min(dm, 1440 - dm) > T.refDate.minutes) flags.push({ id: "reftime", layer: "reference", severity: "red", detail: "Printed " + time + ", reference says " + m[2] + ":" + m[3] });
    }
    return { flags: flags, checked: [{ label: "Date agrees with the " + bank.app + " reference", pass: !flags.length }] };
  }

  function label(f) {
    var l = LABEL[f.id];
    if (typeof l === "function") return l(f.app);
    if (l && typeof l === "object") return l[f.field] || l._;
    return l || "Something looks off";
  }

  function combine(parts) {
    var flags = [], checked = [];
    parts.forEach(function (p) { if (p) { flags = flags.concat(p.flags); checked = checked.concat(p.checked); } });
    var reds = flags.filter(function (f) { return f.severity === "red"; }), ambers = flags.filter(function (f) { return f.severity === "amber"; });
    var layers = {}, topics = {}, both = false;
    flags.forEach(function (f) { layers[f.layer] = 1; var t = TOPIC[f.id] || f.id; topics[t] = topics[t] || {}; topics[t][f.layer] = 1; if (topics[t].pixel && topics[t].model) both = true; });
    var ambLayers = {}, fields = {}, sameField = false;
    ambers.forEach(function (f) { ambLayers[f.layer] = 1; if (f.layer === "model" && f.field) { if (fields[f.field] && fields[f.field] !== f.id) sameField = true; fields[f.field] = f.id; } });
    var verdict = reds.length ? T.verdict.anyRed : both ? T.verdict.sameTopicBothLayers
      : Object.keys(ambLayers).length >= 2 ? T.verdict.ambersBothLayers : sameField ? T.verdict.sameFieldModel
      : ambers.length >= T.verdict.ambers ? "suspect" : "ok";
    var score = flags.reduce(function (s, f) { return s * (1 - T.weight[f.severity]); }, 1);
    // One flag per reason, red first.
    var out = [], have = {};
    flags.sort(function (a, b) { return (a.severity === "red" ? 0 : 1) - (b.severity === "red" ? 0 : 1); }).forEach(function (f) {
      var lb = label(f); if (have[lb]) return; have[lb] = 1;
      out.push({ id: f.id, label: lb, detail: f.detail, severity: f.severity, layer: f.layer });
    });
    return { verdict: verdict, score: Math.round(score * 100) / 100, flags: out, checked: checked };
  }

  function run(input, opts) {
    opts = opts || {};
    var slip = opts.slip || null, payload = opts.payload || null;
    // Also accepts the raw code text as payload and a Slip.parse result as slip.
    if (typeof payload === "string") payload = root.Slip ? root.Slip.parse(payload) : null;
    if (slip && slip.slip === true && "crcPass" in slip) { if (!payload || !payload.slip) payload = slip; slip = null; }
    // A named File is a chosen photo; a canvas or an unnamed Blob is a camera frame.
    var src = opts.source || (typeof File !== "undefined" && input instanceof File ? "file" : "camera");
    var bank = payload && payload.bank ? payload.bank : slip && slip.bankName && root.Slip ? root.Slip.bankCode(slip.bankName) : null;
    var ctx = { source: src, bank: bank, bankName: slip && slip.bankName, demo: !!(payload && DEMO_REF.test(payload.ref || "")), debug: !!opts.debug, codeOk: !!(payload && payload.ok) };
    return load(input).then(function (im) {
      var small = draw(im.img, im.w, im.h, T.side), big = draw(im.img, im.w, im.h, T.modelSide);
      var m = model(big, ctx).catch(function () { return { flags: [], checked: [{ label: "Model look check", pass: false }], unavailable: true }; });
      var p; try { p = pixels(small, ctx); } catch (e) { p = null; }
      return m.then(function (mm) {
        var res = combine([p, mm, refCheck(ctx, slip, mm, payload)]);
        if (!p && mm.unavailable) throw new Error("both layers failed");
        if (opts.debug) res.debug = { pixel: p && p.stats, templateMatch: mm.templateMatch, raw: [].concat(p ? p.flags : [], mm.flags) };
        return res;
      });
    });
  }

  function check(input, opts) {
    var fail = { verdict: "ok", score: null, flags: [], checked: [], unavailable: true };
    return new Promise(function (resolve) {
      var t = setTimeout(function () { resolve(fail); }, T.totalMs);
      try { run(input, opts).then(function (r) { clearTimeout(t); resolve(r); }, function () { clearTimeout(t); resolve(fail); }); }
      catch (e) { clearTimeout(t); resolve(fail); }
    });
  }

  root.SlipForensics = { check: check, T: T, BANK: BANK };
})(window);
