// Verify tab (live camera scan, or a chosen photo) and Ledger tab wiring. Fictional data only.
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var baht = function (n) { return "฿" + Number(n).toLocaleString("en-GB", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 }); };
  var hhmm = function (iso) { return new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }); };
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };

  if (confirmSlip.demo) $("demo-badge").hidden = false;

  // Fingerprints: SHA-256 of a chosen photo file against its reference. Only compares with images this shop recorded.
  // Camera frames are never fingerprinted: two frames of the same slip always differ byte for byte, so a reused
  // reference from the camera reads "Already used at HH:MM", and "edited" applies to chosen photo files only.
  var FPKEY = "slipprints.v1";
  function prints() { try { return JSON.parse(localStorage.getItem(FPKEY)) || {}; } catch (e) { return {}; } }
  function hashFile(f) {
    return f.arrayBuffer().then(function (b) { return crypto.subtle.digest("SHA-256", b); }).then(function (d) {
      return Array.from(new Uint8Array(d)).map(function (x) { return x.toString(16).padStart(2, "0"); }).join("");
    });
  }

  // The vendor's own PromptPay name, set once. The receiver read off the slip is checked against it.
  var MEKEY = "vendor.name.v1";
  if (localStorage.getItem(MEKEY) === null) localStorage.setItem(MEKEY, "Malee Demo");
  $("me-name").value = localStorage.getItem(MEKEY) || "";
  $("me-name").addEventListener("change", function () { localStorage.setItem(MEKEY, $("me-name").value.trim()); });
  // Case and spacing insensitive; a masked token such as "Som***" or an initial such as "P." matches by prefix.
  function sameName(read, mine) {
    var norm = function (s) { return String(s).toLowerCase().replace(/^(mr|mrs|ms|miss)\.?\s+/, "").trim(); };
    var a = norm(read), b = norm(mine);
    if (a.replace(/[\s.]/g, "") === b.replace(/[\s.]/g, "")) return true;
    var ra = a.split(/\s+/), mb = b.split(/\s+/);
    if (ra.length > mb.length) return false;
    return ra.every(function (t, i) {
      var v = mb[i], star = t.indexOf("*");
      if (star > 0) return v.indexOf(t.slice(0, star)) === 0;
      if (star === 0) return false;
      if (/\.$/.test(t)) return v.indexOf(t.slice(0, -1)) === 0;
      return t === v;
    });
  }

  function amount() { var v = parseFloat(String($("expect").value).replace(/,/g, "")); return v > 0 ? v : null; }
  function note(t) { $("scan-note").textContent = t || ""; }

  // When the slip was paid and who sent it, kept for the consistency checks. The demo bank holds both for its own slips.
  function recent(hm) {
    var d = new Date(), p = hm.split(":"); d.setHours(+p[0], +p[1], 0, 0);
    if (d > Date.now()) d = new Date(d.getTime() - 864e5);
    return d.toISOString();
  }
  function slipTime(date, time) {
    if (!/^\d{1,2}:\d{2}$/.test(time || "")) return null;
    if (!date) return recent(time);
    var d = new Date(date + "T" + (time.length < 5 ? "0" : "") + time + ":00");
    return !isNaN(d) && d <= Date.now() + 60000 ? d.toISOString() : null;
  }
  function demoFacts(r) {
    if (!confirmSlip.demo) return Promise.resolve({});
    return fetch("demo-bank.json", { cache: "no-store" }).then(function (x) { return x.json(); }).then(function (list) {
      return list.filter(function (x) { return x.bank === r.bank && x.ref === r.ref; })[0] || {};
    }).catch(function () { return {}; });
  }

  // Camera: a live viewfinder while the Verify tab is open. ?fakecam=<image url> stands in for a camera in tests.
  var stream = null, raf = 0, busy = false, last = 0, turn = 0, wanted = false, decoding = false;
  var video = $("video"), canvas = document.createElement("canvas"), ctx = canvas.getContext("2d", { willReadFrequently: true });
  var crop = document.createElement("canvas"), cctx = crop.getContext("2d", { willReadFrequently: true });
  // "session:<key>" reads a data URL from sessionStorage, for images too long for an address.
  var fake = new URLSearchParams(location.search).get("fakecam");
  if (fake && fake.indexOf("session:") === 0) fake = sessionStorage.getItem(fake.slice(8));
  var native = null;
  try { if ("BarcodeDetector" in window) native = new BarcodeDetector({ formats: ["qr_code"] }); } catch (e) { native = null; }
  window.scanDecoder = native ? "BarcodeDetector" : "jsQR";

  function fakeStream() {
    var c = document.createElement("canvas"); c.width = 1280; c.height = 720;
    var x = c.getContext("2d"), img = new Image(), seen = false, t0 = performance.now();
    var paint = function () {
      x.fillStyle = "#222"; x.fillRect(0, 0, c.width, c.height);
      if (img.complete && img.naturalWidth && performance.now() - t0 > 1000) {
        var k = Math.min(c.width / img.naturalWidth, c.height / img.naturalHeight), w = img.naturalWidth * k, h = img.naturalHeight * k;
        x.drawImage(img, (c.width - w) / 2, (c.height - h) / 2, w, h);
        if (!seen) { seen = true; window.fakeShownAt = performance.now(); }
      }
    };
    img.src = fake; var timer = setInterval(paint, 33); paint();
    var s = c.captureStream(30), tr = s.getTracks()[0], end = tr.stop.bind(tr);
    tr.stop = function () { clearInterval(timer); end(); };
    return Promise.resolve(s);
  }

  // Styles the shared sheet lacks: contrast on a white slip, a waiting screen, larger verdict text.
  var css = document.createElement("style");
  css.textContent = ".vf-frame{mix-blend-mode:difference}.vf-badge,.vf-note{background:rgba(0,0,0,.72);color:#fff}.vf-note{left:50%;right:auto;transform:translateX(-50%);width:max-content;max-width:calc(100% - 32px);padding:8px 14px;border-radius:var(--rs);top:calc(42% + 190px)}" +
    ".vf-tools .pill-act{background:#1c1c1e;color:#fff;min-height:48px}.live-verdict{overflow:auto;-webkit-overflow-scrolling:touch}.live-verdict.wait{background:#1c1c1e;color:#fff}" +
    ".live-verdict .lv-title{font-size:48px;letter-spacing:-.02em}.live-verdict .lv-sub{font-size:20px;font-weight:600}.lv-extra{font-size:20px;font-weight:600}" +
    "body.verdict-on::after{display:none}.live-verdict{justify-content:safe center}.live-verdict .lv-rows div{font-size:18px;font-weight:600;min-height:44px;align-items:baseline}.live-verdict .lv-rows dd{white-space:nowrap;flex:none}.live-verdict .lv-label{opacity:1;font-size:13px}#lv-item{min-height:48px;font-size:17px}";
  document.head.appendChild(css);
  $("lv-title").after($("lv-demo"));
  var hint = 0, seenAt = 0;
  function hintOn() { clearTimeout(hint); note("Hold the slip code in the frame"); hint = setTimeout(function () { if (stream && !busy) note(Date.now() - seenAt < 6000 ? "" : "No code found. Choose a photo."); }, 9000); }

  function start() {
    wanted = true;
    if (stream || document.hidden || location.hash !== "#verify") return;
    note("");
    var get = fake ? fakeStream() : (navigator.mediaDevices && navigator.mediaDevices.getUserMedia ?
      navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false }) :
      Promise.reject(new Error("none")));
    get.then(function (s) {
      if (!wanted || location.hash !== "#verify" || document.hidden) { s.getTracks().forEach(function (t) { t.stop(); }); return; }
      stream = s; video.srcObject = s; video.play().catch(function () {});
      raf = requestAnimationFrame(tick); hintOn();
    }).catch(function (e) { note(e && e.name === "NotAllowedError" ? "Camera is blocked. Allow it, or choose a photo." : "No camera. Choose a photo."); });
  }
  function stop() {
    wanted = false; cancelAnimationFrame(raf); clearTimeout(hint);
    if (stream) stream.getTracks().forEach(function (t) { t.stop(); });
    stream = null; video.srcObject = null;
  }

  // Each try: the full frame, then one crop at up to 2x, starting with the centre and rotating on failure.
  var CROPS = [[0.25, 0.25, 0.5], [0, 0.25, 0.5], [0.5, 0.25, 0.5], [0.25, 0, 0.5], [0.25, 0.5, 0.5], [0.125, 0.125, 0.75]];
  function region(rx, ry, rs) {
    var w = video.videoWidth, h = video.videoHeight, sw = w * rs, sh = h * rs, k = Math.min(2, 1200 / Math.max(sw, sh));
    crop.width = Math.round(sw * k); crop.height = Math.round(sh * k);
    cctx.drawImage(video, w * rx, h * ry, sw, sh, 0, 0, crop.width, crop.height);
    return crop;
  }
  function decode(src, c2) {
    if (native) return native.detect(src).then(function (a) { return a.length ? a[0].rawValue : null; }).catch(function () { return null; });
    var q = jsQR(c2.getImageData(0, 0, src.width, src.height).data, src.width, src.height, { inversionAttempts: "dontInvert" });
    return Promise.resolve(q && q.data ? q.data : null);
  }
  function tick(t) {
    if (!stream) return;
    raf = requestAnimationFrame(tick);
    if (busy || decoding || t - last < 83 || video.readyState < 2 || !video.videoWidth) return;
    last = t; decoding = true;
    var w = video.videoWidth, h = video.videoHeight, k = Math.min(1, 960 / Math.max(w, h));
    canvas.width = Math.round(w * k); canvas.height = Math.round(h * k);
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    decode(canvas, ctx).then(function (v) {
      if (v) return v;
      var c = CROPS[turn++ % CROPS.length];
      return decode(region(c[0], c[1], c[2]), cctx);
    }).then(function (v) {
      decoding = false; if (v) seenAt = Date.now();
      if (v && done[v] && Date.now() - (inView[v] || 0) < 1500) inView[v] = Date.now();
      if (!v || busy || !stream || recentlyDone(v)) return;
      found(v);
    });
  }

  // Debounce: a slip whose result was dismissed less than 5 seconds ago is ignored while it stays in view.
  var done = {};
  // A slip that stays in view after its result closed is not checked again until it has left the frame for 1.5 seconds.
  var inView = {};
  function recentlyDone(v) { return done[v] && (Date.now() - done[v] < 5000 || Date.now() - (inView[v] || 0) < 1500); }

  function found(text) {
    busy = true; window.decodedAt = performance.now();
    note(""); if (navigator.vibrate) navigator.vibrate(40);
    var full = document.createElement("canvas"); full.width = video.videoWidth; full.height = video.videoHeight;
    full.getContext("2d").drawImage(video, 0, 0);
    full.toBlob(function (bl) { run(text, null, bl, true); }, "image/jpeg", 0.9);
  }

  function onRoute() { if (location.hash === "#verify") start(); else stop(); if (location.hash === "#ledger") renderLedger(); }
  document.addEventListener("visibilitychange", function () { if (document.hidden) stop(); else if (location.hash === "#verify") start(); });

  function fromPhoto(f, slipOnly) {
    var img = new Image(), url = URL.createObjectURL(f);
    img.onload = function () {
      var k = Math.min(1, 1600 / Math.max(img.width, img.height));
      canvas.width = Math.round(img.width * k); canvas.height = Math.round(img.height * k);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height); URL.revokeObjectURL(url);
      var q = jsQR(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height);
      busy = true;
      hashFile(f).catch(function () { return null; }).then(function (fp) { run(q && q.data ? q.data : "", fp, f, false, slipOnly); });
    };
    img.onerror = function () { URL.revokeObjectURL(url); note("Could not read that photo."); };
    img.src = url;
  }
  $("sale-photo").addEventListener("change", function (e) { var f = e.target.files[0]; e.target.value = ""; if (f) fromPhoto(f, false); });
  $("scan-photo").addEventListener("change", function (e) { var f = e.target.files[0]; e.target.value = ""; if (f) fromPhoto(f, true); });
  $("slip-only-toggle").addEventListener("click", function () { $("slip-only").hidden = !$("slip-only").hidden; });

  // Decide: plain code turns what is known into checks, one colour and one line. Called again as each part arrives.
  function judge(s) {
    var r = s.r, rows = [], red = [], amber = [], read = s.read && s.read !== "failed" ? s.read.slip || {} : null;
    var row = function (label, state, fromSlip, text) { rows.push({ label: label, state: state, fromSlip: !!fromSlip, text: text }); };
    if (r.slip) {
      row("Slip code intact", r.ok ? "pass" : "fail");
      if (!r.ok) { red.push(r.crcPass ? r.errors.join(". ") : "Slip code broken"); row("Not used before", null, false, "Not checked"); row("Bank", null, false, "Not checked"); }
    } else if (read && read.amount != null) amber.push("No slip code found. Cannot check.");
    else if (s.read) red.push("Not a slip");
    if (r.ok) {
      if (s.edited) { row("Same image as before", "fail"); red.push("Same payment reference, different image. This slip has been edited."); }
      row(s.used ? "Used before at " + hhmm(s.used.time) : "Not used before", s.used ? "fail" : "pass");
      if (s.used) red.push("Already used at " + hhmm(s.used.time));
      var b = s.bank;
      if (s.used || s.edited) row("Bank", null, false, "Not checked");
      else if (!b) row("Bank: asking", null, false, "Asking");
      else if (b.confirmed) row(window.Bank && Bank.source() === "easyslip" ? "Bank: EasySlip" : "Bank: demo bank", "pass");
      else if (b.reason === "amount") { row("Bank: shows " + baht(b.amount), "fail"); red.push("Bank shows " + baht(b.amount) + ", expected " + baht(s.expect)); }
      else if (b.reason === "unknown") { var src = window.Bank && Bank.source() === "easyslip" ? "the bank" : "the demo bank"; row("Bank: not found at " + src, null, false, "Not found"); amber.push("Slip reads correctly. Not found at " + src + "."); }
      else { row("Bank: not reached", null, false, "Not checked"); amber.push("Slip reads correctly. Bank not reached."); }
    }
    var bankAmt = s.bank && s.bank.amount != null ? s.bank.amount : null, printed = read && read.amount != null ? Number(read.amount) : null;
    if (read) {
      // An edited amount is the reason shown first.
      if (printed != null && bankAmt != null && Math.abs(printed - bankAmt) > 0.004) { red.push("Slip says " + baht(printed) + ". Bank says " + baht(bankAmt) + "."); row("Slip " + baht(printed) + ", bank " + baht(bankAmt), "fail", true); }
      else if (printed != null && s.expect != null && Math.abs(printed - s.expect) > 0.004) { red.push("Slip says " + baht(printed) + ". You expected " + baht(s.expect) + "."); row("Slip " + baht(printed) + ", expected " + baht(s.expect), "fail", true); }
      var mine = localStorage.getItem(MEKEY) || "";
      if (read.receiverName && mine) {
        var okName = sameName(read.receiverName, mine);
        row(okName ? "Paid to you" : "Paid to " + read.receiverName + ", not to you", okName ? "pass" : "fail", true);
        if (!okName) red.push("Paid to " + read.receiverName + ", not to you.");
      } else if (read.receiverName) row("Receiver: " + read.receiverName, null, true, "Your name not set");
      var when = slipTime(read.date, read.time);
      if (when) {
        var age = Date.now() - new Date(when), today = new Date(when).toDateString() === new Date().toDateString();
        var at = (today ? "" : new Date(when).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) + " ") + hhmm(when);
        if (age > 864e5) { row("Old slip, " + at, "fail", true); red.push("Old slip"); }
        else if (age > 10 * 60000) { row("Slip is from " + at, "warn", true); amber.push("Slip is from " + at); }
        else row("Paid at " + at, "pass", true);
      } else row("Time not read", null, true, "Not read");
      if (!s.slipOnly) {
        var name = s.itemName !== undefined ? s.itemName : (s.read.item && s.read.item.name) || null, price = name ? Menu.price(name) : null, amt = bankAmt != null ? bankAmt : printed;
        s.sale = { itemName: name, qty: 1, mismatch: false, menuPrice: price };
        if (name && price && amt > 0) {
          var q = amt / price;
          if (q >= 1 && Math.abs(q - Math.round(q)) < 1e-9) s.sale.qty = Math.round(q);
          else { s.sale.mismatch = true; amber.push("Price does not match the menu"); }
        }
      }
    } else if (s.read === "failed" && s.file) row("Could not read the slip image", null, true, "Failed");
    else if (s.file && !s.read) row("Reading slip", null, true, "Reading");
    var total = bankAmt != null ? bankAmt : s.expect != null ? s.expect : printed;
    // Green only once the slip has been read too, so a verdict never turns from green to red.
    var kind = red.length ? "bad" : amber.length ? "warn" : s.bank && s.bank.confirmed && (s.read || !s.file) ? "good" : "wait";
    var title = kind === "bad" ? "Stop" : kind === "warn" ? "Not confirmed" : kind === "wait" ? "Checking" : "Confirmed";
    var sub = kind === "bad" ? red[0] : kind === "warn" ? amber.join(" ") : "";
    var extra = kind === "bad" ? "Do not hand over goods" : kind === "good" ? (window.Bank && Bank.source() === "easyslip" ? "Bank confirmed" : "Confirmed by demo bank") : "";
    return { kind: kind, title: title, sub: sub, extra: extra, rows: rows, amount: total, printed: printed, final: !!s.read && kind !== "wait", status: kind === "bad" ? "rejected" : kind === "good" ? "confirmed" : "unconfirmed" };
  }

  // The verdict covers the viewfinder and draws again as each part arrives. Tap, or 4 seconds after the final result, closes it.
  var shown = null, closeTimer = 0;
  function draw(s) {
    var v = judge(s), el = $("live-verdict");
    el.className = "live-verdict " + v.kind + (el.hidden ? "" : " in");
    $("lv-amt").textContent = v.amount != null ? baht(v.amount) : "";
    $("lv-title").textContent = v.title; $("lv-sub").textContent = v.sub || "";
    var mark = function (x) { return x.state === "pass" ? "Pass" : x.state === "fail" ? "Fail" : x.state === "warn" ? "Check" : x.text || "Unknown"; };
    var list = function (a) { return a.map(function (x) { return "<div><dt>" + esc(x.label) + "</dt><dd>" + esc(mark(x)) + "</dd></div>"; }).join(""); };
    $("lv-checks").innerHTML = list(v.rows.filter(function (x) { return !x.fromSlip; }));
    var readRows = v.rows.filter(function (x) { return x.fromSlip; });
    $("lv-read").innerHTML = readRows.length ? '<p class="lv-label">Read from slip</p><dl class="detail-rows lv-rows">' +
      list(readRows) + "</dl>" : "";
    var it = $("lv-item");
    if (s.sale && !s.order && v.final && v.kind !== "bad") {
      it.hidden = false;
      it.innerHTML = '<option value="">Add a dish (optional)</option>' + Menu.names().map(function (n) { return '<option value="' + esc(n) + '">' + esc(n) + "</option>"; }).join("");
      it.value = s.sale.itemName || "";
    } else it.hidden = true;
    var od = $("lv-order");
    od.hidden = !(s.order && v.kind !== "bad");
    if (!od.hidden) od.textContent = "Order #" + s.order.n + ": " + s.order.items.map(function (i) { return (i.qty > 1 ? i.qty + " " : "") + i.name; }).join(", ");
    $("lv-demo").textContent = v.extra; $("lv-demo").hidden = !v.extra;
    document.body.classList.add("verdict-on");
    if (el.hidden) { el.hidden = false; requestAnimationFrame(function () { el.classList.add("in"); }); window.verdictAt = performance.now(); }
    window.lastVerdict = { kind: v.kind, title: v.title, sub: v.sub, final: v.final };
    if (v.final && !s.saved) save(s, v);
    if (v.final && !closeTimer) closeTimer = setTimeout(dismiss, 4000);
    return v;
  }
  function dismiss() {
    clearTimeout(closeTimer); closeTimer = 0;
    var el = $("live-verdict"); el.classList.remove("in");
    if (shown) { done[shown.text] = inView[shown.text] = Date.now(); }
    shown = null;
    setTimeout(function () { el.hidden = true; document.body.classList.remove("verdict-on"); busy = false; if (stream) hintOn(); }, 150);
  }
  $("live-verdict").addEventListener("click", function (e) { if (e.target.id !== "lv-item") dismiss(); });
  $("lv-item").addEventListener("change", function () {
    if (!shown) return;
    clearTimeout(closeTimer); closeTimer = setTimeout(dismiss, 4000);
    var s = shown; s.itemName = $("lv-item").value || null; draw(s);
    if (s.entryId && s.sale) { Sales.put(s.entryId, { itemName: s.sale.itemName, qty: s.sale.qty, mismatch: s.sale.mismatch, menuPrice: s.sale.menuPrice }); renderLedger(); }
  });

  // Green and amber save without a tap; a red result is kept once as a rejected entry. Corrections happen in the Ledger.
  var logged = {};
  function save(s, v) {
    s.saved = true;
    var r = s.r, read = s.read && s.read !== "failed" ? s.read.slip || {} : {};
    if (v.amount == null) { if (v.kind !== "bad") $("lv-sub").textContent = "Not saved. Amount not read. " + (v.sub || ""); return; }
    if (v.kind === "bad") { var key = s.text || ("img" + Date.now()); if (logged[key]) return; logged[key] = 1; }
    if (s.fp && r.ref && v.status !== "rejected") { var m = prints(); if (!m[r.ref]) { m[r.ref] = s.fp; localStorage.setItem(FPKEY, JSON.stringify(m)); } }
    var order = null;
    if (v.kind !== "bad" && window.Orders && typeof Orders.matchPaid === "function") { try { order = Orders.matchPaid(v.amount) || null; } catch (e) { order = null; } }
    if (order && order.items) { s.order = order; $("lv-item").hidden = true; draw(s); }
    var when = slipTime(read.date, read.time) || (s.facts && s.facts.time ? recent(s.facts.time) : undefined);
    var sender = read.senderName || (s.facts && s.facts.sender) || null;
    Ledger.add({ type: "income", amount: v.amount, bank: r.bank || null, ref: r.ref || null, status: v.status, time: when }).then(function (entry) {
      s.entryId = entry.id;
      var meta = { senderName: sender, receiver: read.receiverName || null, source: window.Bank ? Bank.source() : "demo" };
      if (s.order) meta.items = s.order.items;
      else if (s.sale) Object.assign(meta, { itemName: s.sale.itemName, qty: s.sale.qty, mismatch: s.sale.mismatch, menuPrice: s.sale.menuPrice, paidAt: read.time || "unknown" });
      Sales.put(entry.id, meta);
      if (pendingRefs[r.ref] === s) delete pendingRefs[r.ref];
      renderLedger();
    });
  }

  // QR checks and the bank lookup first (fast), then the model reads the same frame. pendingRefs covers the gap before saving.
  var pendingRefs = {};
  function run(text, fp, file, live, slipOnly) {
    var r = Slip.parse(text), s = { text: text, r: r, fp: fp, file: file, expect: amount(), slipOnly: !!slipOnly };
    if (!r.slip && live) { busy = false; return; }
    shown = s;
    if (r.ok) {
      var p = pendingRefs[r.ref];
      s.used = Ledger.hasRef(r.ref) || (p && p !== s ? { time: p.at } : null);
      // Edited applies to chosen photo files only (see the fingerprint note above).
      var seen = prints()[r.ref]; s.edited = !!(fp && seen && seen !== fp);
      if (!s.used && !s.edited) { s.at = new Date().toISOString(); pendingRefs[r.ref] = s; }
    }
    var bad = r.slip && (!r.ok || s.used || s.edited);
    if (r.slip) draw(s);
    var bank = r.ok && !bad ? confirmSlip({ bank: r.bank, ref: r.ref, amount: s.expect, payload: text }).then(function (b) {
      s.bank = b; if (b.confirmed) return demoFacts(r).then(function (f) { s.facts = f; });
    }).catch(function () { s.bank = { confirmed: false, reason: "unavailable" }; }) : Promise.resolve();
    bank.then(function () { if (shown === s && !bad) draw(s); });
    var look = file && !bad ? Vision.read("sale", file, { menu: Menu.names() }).catch(function () { return "failed"; }) : Promise.resolve("failed");
    Promise.all([bank, look]).then(function (a) {
      s.read = a[1] || "failed";
      if (bad) s.file = null;
      if (shown === s) draw(s); else if (!s.saved) save(s, judge(s));
    });
  }

  // Ledger
  var STATUS = { confirmed: ["Confirmed by demo bank", "tag later pos"], unconfirmed: ["Not confirmed", "tag large"], rejected: ["Rejected", "tag over"], manual: ["Manual", "tag later"] };

  function renderLedger() {
    var list = Ledger.all(), today = new Date().toDateString();
    var counts = function (e) { var m = Sales.get(e.id); return e.status !== "rejected" && !(m && m.removed); };
    var td = list.filter(function (e) { return new Date(e.time).toDateString() === today && counts(e); });
    var sum = function (a) { return a.reduce(function (s, e) { return s + e.amount; }, 0); };
    var inc = sum(td.filter(function (e) { return e.type === "income" && e.status === "confirmed"; }));
    var unc = sum(td.filter(function (e) { return e.type === "income" && e.status === "unconfirmed"; }));
    var out = td.filter(function (e) { return e.type === "cost"; }).reduce(function (s, e) { return s + e.amount; }, 0);
    $("l-net").textContent = baht(inc - out); $("l-net").className = "headline " + (inc - out < 0 ? "bad" : "");
    $("l-in").textContent = baht(inc) + " confirmed" + (unc ? ", " + baht(unc) + " not confirmed" : ""); $("l-out").textContent = baht(out) + " costs";
    if (!$("close-day").hidden) renderClose();
    if (!list.length) { $("l-list").innerHTML = '<p class="empty">No payments checked yet</p>'; return; }
    var days = {}, order = [];
    list.slice().reverse().forEach(function (e) {
      var d = new Date(e.time).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
      if (!days[d]) { days[d] = []; order.push(d); }
      days[d].push(e);
    });
    $("l-list").innerHTML = order.map(function (d) {
      return '<div class="day"><span>' + d + '</span></div><div class="group glass">' + days[d].map(function (e) {
        var s = STATUS[e.status] || STATUS.manual, cost = e.type === "cost";
        var sm = Sales.get(e.id) || {}, what = sm.items && sm.items.length ? sm.items.map(function (i) { return i.name + (i.qty > 1 ? " x" + i.qty : ""); }).join(", ") : sm.itemName ? sm.itemName + (sm.qty > 1 ? " x" + sm.qty : "") : (e.bank && Slip.BANKS[e.bank]) || (cost ? "Cost" : "Income");
        return '<div class="item"><div class="row"><span class="mark">' + (cost ? "C" : "I") + '</span><div class="m">' + hhmm(e.time) + '<small>' +
          esc(what) + '<span class="' + s[1] + '">' + (sm.removed ? "Removed" : e.status === "confirmed" && sm.source === "easyslip" ? "Bank confirmed" : s[0]) + '</span></small></div><div class="a">' + (cost ? "-" : "") + baht(e.amount) + '</div></div></div>';
      }).join("") + "</div>";
    }).join("");
  }

  // Close day: totals for today and only the exceptions. Remove sets a flag in the side map, the hash chain is never touched.
  function renderClose() {
    var today = new Date().toDateString(), box = $("close-day");
    var td = Ledger.all().filter(function (e) { return new Date(e.time).toDateString() === today; });
    var meta = function (e) { return Sales.get(e.id) || {}; };
    var live = td.filter(function (e) { return e.status !== "rejected" && !meta(e).removed; });
    var sales = live.filter(function (e) { return e.type === "income"; });
    var sum = function (a) { return a.reduce(function (s, e) { return s + e.amount; }, 0); };
    var inc = sum(sales.filter(function (e) { return e.status === "confirmed"; })), unc = sum(sales.filter(function (e) { return e.status === "unconfirmed"; }));
    var out = sum(live.filter(function (e) { return e.type === "cost"; }));
    var tally = {};
    // Each dish counts by its own quantity, so a multi-dish order adds to every dish in it.
    sales.forEach(function (e) {
      var m = meta(e), list = m.items && m.items.length ? m.items : m.itemName ? [{ name: m.itemName, qty: m.qty || 1 }] : [];
      list.forEach(function (i) { if (i.name) tally[i.name] = (tally[i.name] || 0) + (Number(i.qty) || 1); });
    });
    var top = Object.keys(tally).sort(function (a, b) { return tally[b] - tally[a]; }).slice(0, 3);
    var ex = td.filter(function (e) {
      var m = meta(e); if (e.type !== "income" || m.reviewed || m.removed) return false;
      return e.status === "rejected" || e.status === "unconfirmed" || m.mismatch;
    });
    var why = function (e) { return e.status === "rejected" ? "Rejected" : e.status === "unconfirmed" ? "Not confirmed" : "Price mismatch"; };
    var rows = [["Sales", String(sales.length)], ["Checked by demo bank", baht(inc)], ["Income not confirmed", baht(unc)], ["Costs", baht(out)], ["Net", baht(inc - out)]];
    if (top.length) { rows.push(["Top items", ""]); top.forEach(function (n) { rows.push([esc(n), "x" + tally[n]]); }); } else rows.push(["Top items", "None"]);
    box.innerHTML = '<div class="panel-head"><h2>Today</h2></div><dl class="detail-rows">' + rows.map(function (r) { return "<div><dt>" + r[0] + "</dt><dd>" + r[1] + "</dd></div>"; }).join("") + "</dl>" +
      '<div class="panel-head" style="margin-top:16px"><h2>Exceptions</h2><span>' + ex.length + "</span></div>" +
      (ex.length ? '<div class="group glass">' + ex.map(function (e) {
        var m = meta(e);
        return '<div class="item"><div class="row"><div class="m">' + baht(e.amount) + " " + esc(m.itemName || "") + "<small>" + hhmm(e.time) + '<span class="tag over">' + why(e) + '</span></small></div>' +
          '<div class="a"><button class="pill-act" data-keep="' + e.id + '" type="button">Keep</button> <button class="pill-act" data-drop="' + e.id + '" type="button">Remove</button></div></div></div>';
      }).join("") + "</div>" : '<p class="empty">None</p>');
  }
  $("l-close").addEventListener("click", function () { var b = $("close-day"); b.hidden = !b.hidden; if (!b.hidden) { renderClose(); b.scrollIntoView({ block: "start" }); } });
  $("close-day").addEventListener("click", function (e) {
    var k = e.target.getAttribute("data-keep"), d = e.target.getAttribute("data-drop");
    if (k) Sales.put(k, { reviewed: true }); else if (d) Sales.put(d, { removed: true }); else return;
    renderLedger();
  });

  $("l-check").addEventListener("click", function () {
    Ledger.verify().then(function (v) {
      var n = $("l-result");
      n.className = "bar-note " + (v.ok ? "pos" : "bad");
      n.textContent = v.ok ? "Record intact (" + v.count + " entries)" : "Record broken at entry " + (v.index + 1);
    });
  });

  window.addEventListener("hashchange", onRoute); onRoute();
  renderLedger();
})();
