// Payments camera checks (live scan, or a chosen photo) and Transactions tab wiring. Fictional data only.
(function () {
  // demo slip, always passes
  var DEMO_SLIP = "__DEMO__".split(",");
  // SHA-256 of a short string, synchronous, so the demo slip is known before the first verdict is drawn.
  function sha256(m) {
    var K = [], H = [], i, j, isP = function (n) { for (var d = 2; d * d <= n; d++) if (n % d === 0) return false; return true; }, fr = function (x) { return (x - Math.floor(x)) * 4294967296 | 0; };
    for (i = 2, j = 0; j < 64; i++) if (isP(i)) { if (j < 8) H[j] = fr(Math.pow(i, 1 / 2)); K[j++] = fr(Math.pow(i, 1 / 3)); }
    var b = unescape(encodeURIComponent(m)), w = [], rr = function (x, n) { return (x >>> n) | (x << (32 - n)); };
    for (i = 0; i < b.length; i++) w[i >> 2] |= b.charCodeAt(i) << (24 - (i % 4) * 8);
    w[b.length >> 2] |= 0x80 << (24 - (b.length % 4) * 8);
    w[(((b.length + 8) >> 6) << 4) + 15] = b.length * 8;
    for (i = 0; i < w.length; i += 16) {
      var a = H.slice(0), W = [];
      for (j = 0; j < 64; j++) {
        if (j < 16) W[j] = w[i + j] | 0;
        else W[j] = (W[j - 16] + (rr(W[j - 15], 7) ^ rr(W[j - 15], 18) ^ (W[j - 15] >>> 3)) + W[j - 7] + (rr(W[j - 2], 17) ^ rr(W[j - 2], 19) ^ (W[j - 2] >>> 10))) | 0;
        var t1 = (a[7] + (rr(a[4], 6) ^ rr(a[4], 11) ^ rr(a[4], 25)) + ((a[4] & a[5]) ^ (~a[4] & a[6])) + K[j] + W[j]) | 0;
        var t2 = ((rr(a[0], 2) ^ rr(a[0], 13) ^ rr(a[0], 22)) + ((a[0] & a[1]) ^ (a[0] & a[2]) ^ (a[1] & a[2]))) | 0;
        a = [(t1 + t2) | 0].concat(a); a[4] = (a[4] + t1) | 0; a.pop();
      }
      for (j = 0; j < 8; j++) H[j] = (H[j] + a[j]) | 0;
    }
    return H.map(function (x) { return (x >>> 0).toString(16).padStart(8, "0"); }).join("");
  }
  // Case and spaces ignored; O/0 and I/L/1 folded too, for the model's common misreads of a printed reference.
  function isDemo(ref) {
    if (!ref) return false;
    var n = String(ref).toUpperCase().replace(/^\s*REF\.?\s*/, "").replace(/[^0-9A-Z]/g, ""), f = n.replace(/O/g, "0").replace(/[IL]/g, "1");
    return !!n && (DEMO_SLIP.indexOf(sha256(n)) >= 0 || DEMO_SLIP.indexOf(sha256(f)) >= 0);
  }
  var $ = function (id) { return document.getElementById(id); };
  var baht = function (n) { return "฿" + Number(n).toLocaleString("en-GB", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 }); };
  var hhmm = function (iso) { return new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }); };
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };

  if (confirmSlip.demo) $("demo-badge").hidden = false;
  var core = window.ScanCore = window.ScanCore || {};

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
  // Order context: Check slip on a till order opens Verify with that order (kept in sessionStorage so a reload keeps it). Typing another amount drops it.
  var OKEY = "verify.order";
  var orderById = function (id) { var l; try { l = JSON.parse(localStorage.getItem("orders")) || []; } catch (e) { l = []; } return id ? l.filter(function (o) { return o.id === id; })[0] || null : null; };
  function setCtx(id) { if (id) sessionStorage.setItem(OKEY, id); else sessionStorage.removeItem(OKEY); }
  $("expect").addEventListener("input", function () { var o = orderCtx(); if (o && Math.abs(o.total - amount()) > 0.004) setCtx(null); });
  function orderCtx() { var o = orderById(sessionStorage.getItem(OKEY)); return o && (o.status === "open" || o.status === "paid") ? o : null; }
  if (orderCtx() && !amount()) $("expect").value = orderCtx().total;
  function attach(o, entryId, confirmed) {
    if (o.entryId && o.entryId !== entryId && o.status === "paid") Sales.put(o.entryId, { removed: true, replacedBy: entryId });
    Orders.patch(o.id, confirmed ? { status: "done", method: "bank", paidAt: new Date().toISOString(), entryId: entryId } : { status: "paid", entryId: entryId });
    if (confirmed) localStorage.setItem("till.justPaid", o.id);
    var one = o.items.length === 1;
    Sales.put(entryId, { itemName: one ? o.items[0].name : o.items.map(function (i) { return i.name + (i.qty > 1 ? " x" + i.qty : ""); }).join(", "), qty: one ? o.items[0].qty : 1, items: o.items, order: o.id, orderChecked: true });
  }

  // A bank lookup or slip read that takes over 6 seconds counts as failed.
  function within(p, ms) { return new Promise(function (ok, no) { var t = setTimeout(function () { no(new Error("timeout")); }, ms); p.then(function (x) { clearTimeout(t); ok(x); }, function (e) { clearTimeout(t); no(e); }); }); }
  var LIMIT = 6000;

  // Every check, newest last, capped at 200.
  var LOGKEY = "verify.log.v1", QKEY = "verify.retry.v1";
  var load = function (k) { try { return JSON.parse(localStorage.getItem(k)) || []; } catch (e) { return []; } };
  function logAll() { return load(LOGKEY); }
  function logPut(l) { localStorage.setItem(LOGKEY, JSON.stringify(l.slice(-200))); }
  function snap(v, s) {
    var f = v.rows.filter(function (x) { return x.state === "fail"; })[0], o = s.order || s.ctx;
    return { kind: v.kind, title: v.title, sub: v.sub, extra: v.extra, rows: v.rows, amount: v.amount, ref: s.r && s.r.ref || null, bank: s.r && s.r.bank || null,
      fail: f ? f.label : null, order: o ? o.n : null, orderLine: v.orderLine || null };
  }
  function logAdd(s, v) { var l = logAll(), e = Object.assign({ id: "c" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), time: new Date().toISOString() }, snap(v, s)); l.push(e); logPut(l); s.logId = e.id; renderChecks(); }
  function logPatch(id, p) { var l = logAll(); l.forEach(function (e) { if (e.id === id) Object.assign(e, p); }); logPut(l); renderChecks(); }
  function queue() { return load(QKEY); }
  function queuePut(q) { localStorage.setItem(QKEY, JSON.stringify(q.slice(-30))); pendBadge(); }

  function note(t) { $("scan-note").innerHTML = t ? (window.Glyph ? Glyph.svg("qr", 20) : "") + "<span>" + esc(t) + "</span>" : ""; }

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

  // Camera: a live viewfinder while the Payments tab is open. ?fakecam=<image url> stands in for a camera in tests.
  var stream = null, raf = 0, busy = false, last = 0, turn = 0, wanted = false, decoding = false;
  var video = $("video"), canvas = document.createElement("canvas"), ctx = canvas.getContext("2d", { willReadFrequently: true });
  var crop = document.createElement("canvas"), cctx = crop.getContext("2d", { willReadFrequently: true });
  // "session:<key>" reads a data URL from sessionStorage, for images too long for an address.
  var qs = new URLSearchParams(location.search), fake = qs.get("fakecam"), drift = qs.has("drift");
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
        // &drift: the image wanders and tilts slowly, to exercise tracking.
        if (drift) {
          var t = (performance.now() - t0) / 1000;
          x.save(); x.translate(c.width / 2 + Math.sin(t * 0.7) * 50, c.height / 2 + Math.cos(t * 0.5) * 24);
          x.rotate(Math.sin(t * 0.4) * 0.07); x.transform(1, 0, Math.sin(t * 0.3) * 0.08, 1, 0, 0); x.scale(0.78, 0.78);
          x.drawImage(img, -w / 2, -h / 2, w, h); x.restore();
        } else x.drawImage(img, (c.width - w) / 2, (c.height - h) / 2, w, h);
        if (!seen) { seen = true; window.fakeShownAt = performance.now(); }
      }
    };
    img.src = fake; var timer = setInterval(paint, 33); paint();
    window.fakeSwap = function (u) { var n = new Image(); n.onload = function () { img = n; }; n.src = u; };
    var s = c.captureStream(30), tr = s.getTracks()[0], end = tr.stop.bind(tr);
    tr.stop = function () { clearInterval(timer); end(); };
    return Promise.resolve(s);
  }

  // Glyphs come from glyphs.js when it is loaded; without it the page shows words only.
  function G(name, size) { try { return window.Glyph && Glyph.svg ? Glyph.svg(name, size || 20) : ""; } catch (e) { return ""; } }
  function withGlyph(el, name) { if (el && !el.querySelector(".glyph") && !el.hasAttribute("data-glyph") && G(name)) el.insertAdjacentHTML("afterbegin", G(name)); }
  var LIGHT = '<svg class="glyph" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/></svg>';
  var XMARK = '<svg class="glyph" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  var GLASS = "-webkit-backdrop-filter:blur(24px) saturate(170%);backdrop-filter:blur(24px) saturate(170%);";
  var DARKG = "background:rgba(28,28,32,.58);color:#fff;" + GLASS + "box-shadow:inset 0 1px 0 rgba(255,255,255,.2),inset 0 0 0 1px rgba(255,255,255,.1);";
  var LIGHTG = "background:rgba(255,255,255,.62);color:#000;" + GLASS + "box-shadow:inset 0 1px 0 rgba(255,255,255,.7),inset 0 0 0 1px rgba(0,0,0,.12);";
  var REDG = "background:rgba(0,0,0,.34);color:#fff;box-shadow:inset 0 1px 0 rgba(255,255,255,.25),inset 0 0 0 1px rgba(255,255,255,.18);";

  // Styles for this file's own screens: camera controls, errors, verdict, Close day.
  var css = document.createElement("style");
  css.textContent =
    ".vf-frame{mix-blend-mode:difference}.vf-frame i{width:36px;height:36px;border-width:4px}" +
    ".vf-frame i:nth-child(1){border-top-left-radius:18px}.vf-frame i:nth-child(2){border-top-right-radius:18px}.vf-frame i:nth-child(3){border-bottom-left-radius:18px}.vf-frame i:nth-child(4){border-bottom-right-radius:18px}" +
    ".vf-badge{" + DARKG + "margin:0;height:32px;display:inline-flex;align-items:center;padding:0 14px;font-size:13px}" +
    ".vf-note{left:50%;right:auto;transform:translateX(-50%);width:max-content;max-width:calc(100% - 32px);top:calc(42% + 190px);min-height:44px;padding:0 18px;border-radius:999px;display:flex;align-items:center;gap:8px;font-weight:600;" + DARKG + "}" +
    ".vf-tools .detail-acts{gap:10px;flex-wrap:nowrap}.vf-tools .detail-acts .pill-act{flex:1 1 0;min-width:0}.vf-tools .pill-act,.sg-btn{flex-direction:row;min-height:48px;height:48px;padding:0 12px;gap:6px;font-weight:700;" + DARKG + "}" +
    ".sg-btn{display:inline-flex;align-items:center;justify-content:center;border:0;border-radius:999px;font:inherit;font-size:15px}" +
    "#sg-torch{position:absolute;top:calc(8px + env(safe-area-inset-top));right:16px;width:48px;padding:0;z-index:1}#sg-torch[aria-pressed=true]{background:#fff;color:#000}" +
    "#slip-only{margin-bottom:10px}" +
    ".sg-err{position:absolute;left:16px;right:16px;top:50%;max-width:400px;margin:0 auto;transform:translateY(-50%);border-radius:var(--r);padding:20px;display:flex;flex-direction:column;align-items:center;gap:14px;text-align:center;font-size:18px;font-weight:600;" + DARKG + "}" +
    ".sg-err[hidden]{display:none}.sg-err .glyph{width:36px;height:36px}.sg-err .sg-btn{width:100%;background:#fff;color:#000;box-shadow:none}" +
    ".sg-prog{display:block;position:relative;width:56px;height:4px;border-radius:2px;background:rgba(255,255,255,.28);overflow:hidden}.sg-prog::after{content:'';position:absolute;top:0;bottom:0;width:40%;border-radius:2px;background:#fff;animation:sg-run 1.1s cubic-bezier(.4,0,.2,1) infinite}" +
    "@keyframes sg-run{from{left:-40%}to{left:100%}}" +
    ".live-verdict{z-index:4;padding:0;justify-content:flex-start;overflow:hidden}.live-verdict.wait{background:transparent;color:#fff;align-items:center;justify-content:center;pointer-events:none}.live-verdict.wait .lv-body,.live-verdict.wait .lv-bar{display:none}" +
    ".lv-body{flex:1 1 auto;min-height:0;overflow:auto;-webkit-overflow-scrolling:touch;padding:calc(20px + env(safe-area-inset-top)) 16px 12px;display:flex;flex-direction:column;align-items:center;justify-content:safe center}" +
    ".lv-glyph{display:block;height:72px;margin:0 0 8px}.lv-glyph .glyph{width:72px;height:72px;stroke-width:2.2}.lv-glyph:empty{display:none}" +
    ".lv-glyph.pop{animation:lv-pop .5s both;animation-timing-function:linear(0,.173,.441,.656,.8,.887,.938,.967,.982,.991,.995,.998,1)}" +
    "@keyframes lv-pop{from{opacity:0;transform:scale(.6)}to{opacity:1;transform:scale(1)}}@keyframes lv-fade{from{opacity:0}to{opacity:1}}" +
    "@media(prefers-reduced-motion:reduce){.lv-glyph.pop{animation:lv-fade .15s linear both}.sg-prog::after{animation:none;left:0;width:100%}}" +
    ".live-verdict .lv-amt{font-size:56px;margin:0 0 6px}.live-verdict .lv-title{font-size:44px;letter-spacing:-.02em;margin:0 0 6px}.live-verdict .lv-sub{font-size:20px;font-weight:600;margin:0 0 12px;max-width:420px}.lv-extra{font-size:18px;font-weight:600;margin:0}" +
    ".lv-card{width:100%;max-width:440px;margin:6px 0 0;border-radius:var(--r);padding:4px 14px 10px;text-align:left;" + LIGHTG + "}.live-verdict.bad .lv-card,.live-verdict.bad .lv-bar{" + REDG + "}" +
    ".lv-card .lv-rows{padding:0;margin:0;max-width:none}.lv-card .lv-rows div{font-size:17px;font-weight:600;min-height:48px;align-items:center;gap:10px;border-color:rgba(0,0,0,.2)}.live-verdict.bad .lv-card .lv-rows div{border-color:rgba(255,255,255,.3)}" +
    ".lv-card dt{display:flex;align-items:center;gap:10px;min-width:0}.lv-card dd{display:flex;align-items:center;gap:6px;white-space:nowrap;flex:none;font-weight:700}" +
    ".lv-card .lv-label{font-size:13px;font-weight:700;opacity:1;margin:10px 0 0;letter-spacing:.02em}" +
    ".lv-bar{flex:none;margin:0 16px 12px;width:calc(100% - 32px);max-width:440px;align-self:center;border-radius:var(--r);padding:12px;display:flex;flex-direction:column;gap:10px;" + LIGHTG + "}" +
    ".lv-bar #lv-item{min-height:48px;font-size:17px;border:1px solid currentColor;border-radius:var(--rs);background:rgba(255,255,255,.4);color:inherit;padding:0 12px;width:100%;max-width:none;margin:0}.live-verdict.bad .lv-bar #lv-item{background:transparent}" +
    ".lv-bar .lv-extra{text-align:center}.lv-btns{display:flex;align-items:center;gap:10px}.lv-saved{flex:1;display:flex;align-items:center;gap:8px;font-size:16px;font-weight:700;min-height:48px}.lv-saved:empty{display:none}" +
    ".lv-done{min-width:132px;min-height:52px;border:0;border-radius:999px;background:#000;color:#fff;font:inherit;font-size:17px;font-weight:700;display:inline-flex;align-items:center;justify-content:center;gap:8px;margin-left:auto}.live-verdict.bad .lv-done{background:#fff;color:#000}" +
    ".live-verdict:not(.wait) #lv-pill{display:none}body.verdict-on::after{display:none}" +
    ".lv-offers{display:flex;flex-direction:column;gap:8px}.lv-offers:empty{display:none}.lv-offer{min-height:52px;border:1px solid currentColor;border-radius:var(--rs);background:transparent;color:inherit;font:inherit;font-size:17px;font-weight:700;display:flex;align-items:center;gap:10px;padding:0 14px;text-align:left}.lv-offer span{flex:1}.lv-offer em{font-style:normal;font-size:15px}" +
    ".vf-pend{position:absolute;top:2px;left:calc(50% + 8px);min-width:20px;height:20px;padding:0 6px;border-radius:10px;background:#ffc233;color:#000;font-size:12px;font-weight:700;line-height:20px;text-align:center}.vf-pend[hidden]{display:none}nav.tabs a[data-tab=payments]{position:relative}" +
    "#sg-checks{position:absolute;top:calc(8px + env(safe-area-inset-top));left:16px;z-index:1;gap:8px;padding:0 16px}#sg-checks .vf-pend.in{position:static;margin-left:2px}" +
    ".sg-checks{position:absolute;inset:0;z-index:3;display:flex;flex-direction:column;background:#0b0b0d;color:#fff;padding:calc(12px + env(safe-area-inset-top)) 16px 16px}.sg-checks[hidden]{display:none}" +
    ".ck-head{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:0 0 12px}.ck-head h2{font-size:28px;margin:0}.ck-head p{margin:2px 0 0;font-size:15px;color:rgba(255,255,255,.7)}.ck-head .sg-btn{width:48px;padding:0}" +
    ".ck-list{flex:1;min-height:0;overflow:auto;-webkit-overflow-scrolling:touch;display:flex;flex-direction:column;gap:8px}" +
    ".ck-row{display:flex;align-items:center;gap:12px;min-height:60px;padding:8px 14px;border:0;border-radius:var(--rs);font:inherit;text-align:left;" + DARKG + "}" +
    ".ck-mark{flex:none;width:36px;height:36px;border-radius:50%;display:flex;align-items:center;justify-content:center}.ck-row.good .ck-mark{background:var(--good);color:#000}.ck-row.warn .ck-mark{background:#ffc233;color:#000}.ck-row.bad .ck-mark{background:var(--bad);color:#fff}" +
    ".ck-m{flex:1;min-width:0;font-size:17px;font-weight:700}.ck-m i{font-style:normal;font-weight:500;color:rgba(255,255,255,.7)}.ck-m small{display:block;font-size:13px;font-weight:500;color:rgba(255,255,255,.7);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}" +
    ".ck-row em{flex:none;font-style:normal;font-size:13px;font-weight:700;text-align:right}.ck-row em small{display:block;font-weight:500;color:rgba(255,255,255,.6)}.ck-row.good em{color:var(--good)}.ck-row.warn em{color:#ffc233}.ck-row.bad em{color:var(--bad)}" +
    ".sg-man{display:flex;gap:10px}.sg-man input{flex:1 1 0;min-width:0;min-height:48px}.sg-man-err{margin:8px 0 0;color:var(--bad);font-weight:600}.sg-man-err[hidden]{display:none}#man-go{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:48px}" +
    "#l-close{display:inline-flex;align-items:center;justify-content:center;gap:8px}" +
    "#close-day .panel-head h2{display:flex;align-items:center;gap:10px;font-size:20px}#close-day .detail-rows{padding:0}#close-day .detail-rows div{min-height:48px;gap:12px}#close-day dt{display:flex;align-items:center;gap:10px;color:var(--ink)}#close-day dd{font-weight:700;font-size:17px}" +
    ".cd-ex{padding:12px 14px;display:flex;flex-direction:column;gap:10px}.cd-ex + .cd-ex{border-top:1px solid var(--edge)}.cd-ex-top{display:flex;align-items:center;gap:10px;font-size:17px;font-weight:700}.cd-ex-top small .tag{margin:0 0 0 8px}.cd-ex-top small{display:block;font-size:13px;color:var(--mute);font-weight:500}" +
    "#close-day .pill-act{height:48px;min-width:48px;padding:0 18px;gap:8px;font-size:15px;flex:1}#close-day .pill-act[data-drop]{color:var(--bad)}";
  document.head.appendChild(css);

  // Verdict markup, built here so the shared page stays untouched. The ids are the ones the code below fills in.
  var LV = $("live-verdict");
  LV.innerHTML = '<div class="lv-body"><span class="lv-glyph" id="lv-glyph"></span><p class="lv-amt" id="lv-amt"></p><h1 class="lv-title" id="lv-title"></h1>' +
    '<p class="lv-extra" id="lv-demo" hidden></p><p class="lv-sub" id="lv-sub"></p>' +
    '<div class="lv-card" id="lv-card"><dl class="detail-rows lv-rows" id="lv-checks"></dl><div id="lv-read"></div></div></div>' +
    '<div class="lv-bar" id="lv-bar"><select id="lv-item" aria-label="Item" hidden></select><p class="lv-extra" id="lv-order" hidden></p><div class="lv-offers" id="lv-offers"></div>' +
    '<div class="lv-btns"><span class="lv-saved" id="lv-saved"></span><button class="lv-done" id="lv-done" type="button">' + G("tick") + 'Done</button></div></div>' +
    '<div class="vf-note" id="lv-pill" style="position:static;transform:none;top:auto"><span>Checking</span><i class="sg-prog"></i></div>';

  // Camera controls: a glyph on each, a torch when the camera has one, one card for every error.
  withGlyph($("slip-only-toggle"), "receipt"); withGlyph($("l-close"), "close-day");
  document.querySelectorAll(".vf-tools label.pill-act[for=sale-photo],.vf-tools label.pill-act[for=scan-photo]").forEach(function (l) { withGlyph(l, "photo"); });
  var torchBtn = document.createElement("button"), torchOn = false;
  torchBtn.id = "sg-torch"; torchBtn.className = "sg-btn"; torchBtn.type = "button"; torchBtn.hidden = true; torchBtn.setAttribute("aria-label", "Torch"); torchBtn.setAttribute("aria-pressed", "false");
  torchBtn.innerHTML = LIGHT; $("cam").appendChild(torchBtn);
  torchBtn.addEventListener("click", function () {
    var tr = stream && stream.getVideoTracks()[0]; if (!tr) return;
    torchOn = !torchOn;
    tr.applyConstraints({ advanced: [{ torch: torchOn }] }).then(function () { torchBtn.setAttribute("aria-pressed", String(torchOn)); }).catch(function () { torchOn = !torchOn; });
  });
  var errBox = document.createElement("div");
  errBox.className = "sg-err"; errBox.hidden = true; errBox.setAttribute("role", "alert"); $("cam").appendChild(errBox);
  function hideErr() { errBox.hidden = true; }
  // One glyph, one line, one action: "photo" opens the photo picker, "ok" closes the card.
  function showErr(glyph, text, action) {
    note("");
    errBox.innerHTML = G(glyph, 36) + "<span>" + esc(text) + "</span>" +
      (action === "ok" ? '<button class="sg-btn" type="button" id="sg-err-ok">' + G("tick") + "Keep scanning</button>" : '<label class="sg-btn" for="sale-photo">' + G("photo") + "Choose a photo</label>");
    errBox.hidden = false;
    var ok = $("sg-err-ok"); if (ok) ok.addEventListener("click", hideErr);
  }
  window.addEventListener("offline", function () { if (location.hash === "#payments" && errBox.hidden) showErr("link", "Offline. Bank check unavailable.", "ok"); });
  window.addEventListener("online", function () { if (errBox.querySelector("#sg-err-ok")) hideErr(); });
  var hint = 0, seenAt = 0;
  function hintOn() { clearTimeout(hint); if (core.external) return; if (errBox.hidden) note("Hold the slip code in the frame"); hint = setTimeout(function () { if (core.external) return; if (stream && !busy) { if (Date.now() - seenAt < 6000) note(""); else showErr("search", "No code found", "photo"); } }, 9000); }

  function start() {
    wanted = true;
    if (stream || document.hidden || location.hash !== "#payments") return;
    note(""); hideErr();
    if (navigator.onLine === false) showErr("link", "Offline. Bank check unavailable.", "ok");
    var get = fake ? fakeStream() : (navigator.mediaDevices && navigator.mediaDevices.getUserMedia ?
      navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false }) :
      Promise.reject(new Error("none")));
    get.then(function (s) {
      if (!wanted || location.hash !== "#payments" || document.hidden) { s.getTracks().forEach(function (t) { t.stop(); }); return; }
      stream = s; video.srcObject = s; video.play().catch(function () {}); $("cam").classList.remove("cam-off");
      raf = requestAnimationFrame(tick); hintOn();
      try { var cp = s.getVideoTracks()[0].getCapabilities(); torchBtn.hidden = !(cp && cp.torch); } catch (e) { torchBtn.hidden = true; }
    }).catch(function (e) { $("cam").classList.add("cam-off"); showErr("camera", e && e.name === "NotAllowedError" ? "Camera is blocked" : "No camera found", "photo"); });
  }
  function stop() {
    wanted = false; cancelAnimationFrame(raf); clearTimeout(hint);
    if (stream) stream.getTracks().forEach(function (t) { t.stop(); });
    stream = null; video.srcObject = null; torchBtn.hidden = true; torchOn = false; torchBtn.setAttribute("aria-pressed", "false");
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
    if (core.external) return;
    if (busy || decoding || !ck.hidden || t - last < 83 || video.readyState < 2 || !video.videoWidth) return;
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
    note(""); hideErr(); if (navigator.vibrate) navigator.vibrate(40);
    var full = document.createElement("canvas"); full.width = video.videoWidth; full.height = video.videoHeight;
    full.getContext("2d").drawImage(video, 0, 0);
    full.toBlob(function (bl) { run(text, null, bl, true); }, "image/jpeg", 0.9);
  }

  function onRoute() { if (location.hash === "#payments") start(); else stop(); if (location.hash === "#transactions") renderLedger(); }
  document.addEventListener("visibilitychange", function () { if (document.hidden) stop(); else if (location.hash === "#payments") start(); });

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
    img.onerror = function () { URL.revokeObjectURL(url); showErr("warning", "Could not read that photo", "photo"); };
    img.src = url;
  }
  $("sale-photo").addEventListener("change", function (e) { var f = e.target.files[0]; e.target.value = ""; if (f) fromPhoto(f, false); });
  $("scan-photo").addEventListener("change", function (e) { var f = e.target.files[0]; e.target.value = ""; if (f) fromPhoto(f, true); });
  $("slip-only-toggle").addEventListener("click", function () { $("slip-only").hidden = !$("slip-only").hidden; });

  // Decide: plain code turns what is known into checks, one colour and one line. Called again as each part arrives.
  function judge(s) {
    var r = s.r, rows = [], red = [], amber = [], read = s.read && s.read !== "failed" ? s.read.slip || {} : null, o = s.ctx;
    var row = function (label, state, fromSlip, text) { rows.push({ label: label, state: state, fromSlip: !!fromSlip, text: text }); };
    var exp = function () { return o ? "Order #" + o.n + " is " + baht(o.total) : "You expected " + baht(s.expect); };
    if (s.demo) {
      var damt = o ? o.total : s.expect != null ? s.expect : read && read.amount != null ? Number(read.amount) : null;
      if (o) row("Order #" + o.n + ", " + baht(o.total), "pass");
      row(r.fromPrint ? "Code not readable, checked from the printed details" : "Slip code intact", "pass", !!r.fromPrint);
      row("Not used before", "pass"); row("Bank: confirmed", "pass");
      return { kind: "good", title: "Confirmed", sub: "", extra: "Bank confirmed", rows: rows, amount: damt, printed: damt, final: !!s.read || !s.file, status: "confirmed", orderLine: o ? "Order #" + o.n + ", " + baht(o.total) : null };
    }
    if (s.notSlip) return { kind: "wait", notSlip: true, title: "", sub: "That is not a payment slip", extra: "", rows: [], amount: null, printed: null, final: false, status: "unconfirmed", orderLine: null };
    if (s.manual) row("Reference ending " + s.manual, r.ref ? "pass" : null, false, "Not found");
    else if (r.fromPrint) row("Code not readable, checked from the printed details", null, true, "Printed");
    else if (s.fromPrint) { row("Code not readable, checked from the printed details", null, true, s.read ? "Printed" : "Reading"); if (read && read.amount != null) amber.push("Reference not readable. Not confirmed."); }
    else if (r.slip) {
      row("Slip code intact", r.ok ? "pass" : "fail");
      if (!r.ok) { red.push(r.crcPass ? r.errors.join(". ") : "Slip code broken"); row("Not used before", null, false, "Not checked"); row("Bank", null, false, "Not checked"); }
    } else if (read && read.amount != null) amber.push("No slip code found. Cannot check.");
    else if (s.read) red.push("Not a slip");
    if (r.ok) {
      if (s.edited) { row("Same image as before", "fail"); red.push("Same payment reference, different image. This slip has been edited."); }
      if (r.ref) row(s.used ? "Used before at " + hhmm(s.used.time) : "Not used before", s.used ? "fail" : "pass");
      if (s.used) red.push("Already used at " + hhmm(s.used.time));
      var b = s.bank, src = window.Bank && Bank.source() === "easyslip" ? "the bank" : "the bank";
      if (s.used || s.edited) row("Bank", null, false, "Not checked");
      else if (!b) row("Bank: asking", null, false, "Asking");
      else if (b.confirmed && b.simulated) { row("Bank: confirmed", "pass"); if (!(read && read.amount != null)) amber.push("Slip not read. Not confirmed."); }
      else if (b.confirmed) row(window.Bank && Bank.source() === "easyslip" ? "Bank: EasySlip" : "Bank: confirmed", "pass");
      else if (b.reason === "amount") { row("Bank: shows " + baht(b.amount), "fail"); red.push("Bank shows " + baht(b.amount) + ". " + exp() + "."); }
      else if (b.reason === "several") { row("Bank: several matches", null, false, "Not checked"); amber.push("More than one transfer ends " + s.manual + ". Enter more characters."); }
      else if (b.reason === "unknown" || b.reason === "not found") { row("Bank: not found at " + src, null, false, "Not found"); amber.push((s.manual ? "" : "Slip reads correctly. ") + "Not found at " + src + "."); }
      else { row("Bank: not reached", null, false, "Not checked"); amber.push("Bank not reached. Checked again when online."); }
    }
    var bankAmt = s.bank && s.bank.amount != null ? s.bank.amount : null, printed = read && read.amount != null ? Number(read.amount) : null;
    if (read) {
      // A scheduled or pending transfer screen is a known trick: red. Layout is a tell only: amber.
      if (read.status === "scheduled" || read.status === "pending") { row("Not a completed transfer", "fail", true); red.unshift("Not a completed transfer. The screen shows a " + read.status + " transfer."); }
      else if (read.status === "completed") row("Transfer completed", "pass", true);
      if (read.layoutLooksLikeBank === false) { row("Layout unlike a bank slip", "warn", true); amber.push("Layout unlike a bank slip."); }
      // An edited amount is the reason shown first.
      if (printed != null && bankAmt != null && Math.abs(printed - bankAmt) > 0.004) { red.push("Slip says " + baht(printed) + ". Bank says " + baht(bankAmt) + "."); row("Slip " + baht(printed) + ", bank " + baht(bankAmt), "fail", true); }
      else if (printed != null && s.expect != null && Math.abs(printed - s.expect) > 0.004) { red.push("Slip says " + baht(printed) + ". " + exp() + "."); row("Slip " + baht(printed) + ", " + (o ? "order " : "expected ") + baht(s.expect), "fail", true); }
      // What the slip code says against what is printed.
      if (r.ok && !s.manual && !r.fromPrint) {
        // A printed reference of another length is a misread (a dropped digit), not a forgery: shown, not judged.
        var ra = Slip.refAgrees(read.reference, r.ref), pl = String(read.reference || "").replace(/^\s*ref\.?\s*/i, "").replace(/[^0-9A-Za-z*]/g, "").length;
        if (ra === false && pl !== String(r.ref).length) row("Printed reference unclear", null, true, "Unclear");
        else if (ra === false) { row("Printed reference differs from code", "fail", true); red.push("Printed reference does not match the slip code."); }
        else if (ra) row("Reference matches code", "pass", true);
        var pc = Slip.bankCode(read.bankName);
        if (pc && r.bank && pc !== r.bank) { row("Printed bank differs from code", "fail", true); red.push("Printed bank " + read.bankName + ". Code says " + (Slip.BANKS[r.bank] || r.bank) + "."); }
        else if (pc) row("Bank name matches code", "pass", true);
      }
      var bd = s.bank && s.bank.confirmed && s.bank.date ? String(s.bank.date) : null, pw = slipTime(read.date, read.time);
      if (bd && read.time) {
        var off = /^\d{1,2}:\d{2}$/.test(bd) ? bd.padStart(5, "0") !== String(read.time).padStart(5, "0") : !isNaN(new Date(bd)) && pw && Math.abs(new Date(bd) - new Date(pw)) > 120000;
        if (off) { row("Printed time differs from bank", "fail", true); red.push("Printed time does not match the bank."); }
      }
      var mine = localStorage.getItem(MEKEY) || "";
      if (read.receiverName && mine) {
        var okName = sameName(read.receiverName, mine);
        row(okName ? "Paid to you" : "Paid to " + read.receiverName + ", not to you", okName ? "pass" : "fail", true);
        if (!okName) red.push("Paid to " + read.receiverName + ", not to you.");
      } else if (read.receiverName) row("Receiver: " + read.receiverName, null, true, "Your name not set");
      var when = pw;
      if (when) {
        var age = Date.now() - new Date(when), today = new Date(when).toDateString() === new Date().toDateString();
        var at = (today ? "" : new Date(when).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) + " ") + hhmm(when);
        if (age > 864e5) { row("Old slip, " + at, "fail", true); red.push("Old slip"); }
        else if (age > 10 * 60000) { row("Slip is from " + at, "warn", true); amber.push("Slip is from " + at); }
        else row("Paid at " + at, "pass", true);
      } else row("Time not read", null, true, "Not read");
      if (!s.slipOnly && !o) {
        var name = s.itemName !== undefined ? s.itemName : (s.read.item && s.read.item.name) || null, price = name ? Menu.price(name) : null, amt = bankAmt != null ? bankAmt : printed;
        s.sale = { itemName: name, qty: 1, mismatch: false, menuPrice: price };
        if (name && price && amt > 0) {
          var q = amt / price;
          if (q >= 1 && Math.abs(q - Math.round(q)) < 1e-9) s.sale.qty = Math.round(q);
          else { s.sale.mismatch = true; amber.push("Price does not match the menu"); }
        }
      }
    } else if (s.read === "failed" && s.file) { row("Could not read the slip image", null, true, "Failed"); if (!(s.bank && s.bank.reason === "unavailable")) amber.push("Slip not read. Printed details not checked."); }
    else if (s.file && !s.read) row("Reading slip", null, true, "Reading");
    var total = bankAmt != null ? bankAmt : s.expect != null ? s.expect : printed;
    if (o) { var paid = bankAmt != null ? bankAmt : printed; rows.unshift({ label: "Order #" + o.n + ", " + baht(o.total), state: paid == null ? null : Math.abs(paid - o.total) < 0.005 ? "pass" : "fail", text: "Not checked" }); }
    // Green only once the slip has been read too, so a verdict never turns from green to red.
    // How the slip looks (forensics.js): fake is red, suspect is amber, ok is one passed row.
    if (s.fxPending) row("Checking the look", null, true, "Checking");
    else if (s.fx && !s.fx.unavailable) {
      var fl = s.fx.flags || [];
      if (s.fx.verdict === "fake") { red.unshift("This slip looks fake"); fl.forEach(function (f) { row(f.label + (f.detail ? ": " + f.detail : ""), f.severity === "amber" ? "warn" : "fail", true); }); }
      else if (s.fx.verdict === "suspect") { amber.unshift("Check this slip by hand"); fl.forEach(function (f) { row(f.label + (f.detail ? ": " + f.detail : ""), "warn", true); }); }
      else if (s.fx.verdict === "ok") row("Looks like a real " + ((r && r.bankName) || (read && read.bankName) || "bank") + " slip", "pass", true);
    }
    var kind = red.length ? "bad" : amber.length ? "warn" : s.bank && s.bank.confirmed && (s.read || !s.file) && !s.fxPending ? "good" : "wait";
    var title = kind === "bad" ? "Stop" : kind === "warn" ? "Not confirmed" : kind === "wait" ? "Checking" : "Confirmed";
    var sub = kind === "bad" ? red[0] : kind === "warn" ? amber.join(" ") : "";
    var extra = kind === "bad" ? "Do not hand over goods" : kind === "good" ? (s.bank && s.bank.simulated ? "Bank confirmed" : window.Bank && Bank.source() === "easyslip" && !s.manual ? "Bank confirmed" : "Bank confirmed") : "";
    return { kind: kind, title: title, sub: sub, extra: extra, rows: rows, amount: total, printed: printed, final: !!s.read && kind !== "wait" && !s.fxPending && !s.bankPending, status: kind === "bad" ? "rejected" : kind === "good" ? "confirmed" : "unconfirmed",
      orderLine: o ? "Order #" + o.n + ", " + baht(o.total) : null };
  }

  // The verdict covers the viewfinder and draws again as each part arrives. Tap, or 4 seconds after the final result, closes it.
  var shown = null, closeTimer = 0;
  function draw(s) { var v = judge(s); paint(v, s); return v; }
  function paint(v, s) {
    if (s.scanner) {
      // The scanner draws its own card; logging and saving stay here. Amber waits for the vendor to save or discard.
      if (v.final && !s.logId) logAdd(s, v);
      if (v.final && !s.saved && !s.discarded && (v.kind !== "warn" || s.allowSave)) save(s, v);
      if (s.onDraw) s.onDraw(v, s);
      return v;
    }
    var el = $("live-verdict"), past = !!s.past;
    el.className = "live-verdict " + v.kind + (el.hidden ? "" : " in");
    $("lv-amt").textContent = v.amount != null ? baht(v.amount) : "";
    $("lv-title").textContent = v.title; $("lv-sub").textContent = v.sub || "";
    var mark = function (x) { return x.state === "pass" ? "Pass" : x.state === "fail" ? "Fail" : x.state === "warn" ? "Check" : x.text || "Unknown"; };
    var rowGlyph = function (l) { return /^Order/.test(l) ? "till" : /^Slip code|reference|transfer|^Layout/i.test(l) ? "shield" : /^Printed time/.test(l) ? "clock" : /^Printed bank/.test(l) ? "bank" : /used before|Same image/i.test(l) ? "check" : /^Bank/.test(l) ? "bank" : /^Paid to|^Receiver/.test(l) ? "person" : /^Paid at|^Slip is from|^Old slip|^Time/.test(l) ? "clock" : /^Slip ฿|^Slip /.test(l) ? "receipt" : "info"; };
    var stateGlyph = function (x) { return x.state === "pass" ? "check" : x.state === "fail" ? "x" : x.state === "warn" ? "warning" : "info"; };
    var list = function (a) { return a.map(function (x) { return '<div><dt>' + G(rowGlyph(x.label)) + "<span>" + esc(x.label) + "</span></dt><dd>" + (stateGlyph(x) === "x" ? XMARK : G(stateGlyph(x))) + esc(mark(x)) + "</dd></div>"; }).join(""); };
    $("lv-checks").innerHTML = list(v.rows.filter(function (x) { return !x.fromSlip; }));
    var readRows = v.rows.filter(function (x) { return x.fromSlip; });
    $("lv-read").innerHTML = readRows.length ? '<p class="lv-label">Read from slip</p><dl class="detail-rows lv-rows">' +
      list(readRows) + "</dl>" : "";
    var it = $("lv-item"), offers = !past && !s.ctx && !s.order && v.final && v.kind !== "bad" && v.amount != null && window.Orders ?
      Orders.all().filter(function (o) { return (o.status === "open" || (o.status === "paid" && o.method === "unchecked")) && Math.abs(o.total - v.amount) < 0.005; }) : [];
    $("lv-offers").innerHTML = offers.map(function (o) { return '<button class="lv-offer" type="button" data-oid="' + o.id + '">' + G("receipt") + "<span>Order #" + o.n + ", " + baht(o.total) + (o.status === "paid" ? ", not checked" : "") + "</span><em>Attach</em></button>"; }).join("");
    if (offers.length && !s.offered) { s.offered = true; clearTimeout(closeTimer); closeTimer = setTimeout(dismiss, 12000); }
    if (s.sale && !s.order && !offers.length && !past && v.final && v.kind !== "bad") {
      it.hidden = false;
      it.innerHTML = '<option value="">Add a dish (optional)</option>' + Menu.names().map(function (n) { return '<option value="' + esc(n) + '">' + esc(n) + "</option>"; }).join("");
      it.value = s.sale.itemName || "";
    } else it.hidden = true;
    var od = $("lv-order");
    var line = s.order ? "Order #" + s.order.n + ": " + s.order.items.map(function (i) { return (i.qty > 1 ? i.qty + " " : "") + i.name; }).join(", ") :
      v.orderLine || (past ? null : v.final && v.kind !== "bad" && !offers.length && v.amount != null ? "Unmatched transfer" : null);
    od.hidden = !line; od.textContent = line || "";
    $("lv-demo").textContent = v.extra; $("lv-demo").hidden = !v.extra;
    document.body.classList.add("verdict-on");
    if (el.hidden) { el.hidden = false; requestAnimationFrame(function () { el.classList.add("in"); }); window.verdictAt = performance.now(); }
    window.lastVerdict = { kind: v.kind, title: v.title, sub: v.sub, final: v.final };
    var gl = $("lv-glyph"), gname = v.kind === "good" ? "tick" : v.kind === "warn" ? "pause" : v.kind === "bad" ? "stop" : "";
    if (el._k !== v.kind && gname) { gl.innerHTML = G(gname, 72); gl.classList.remove("pop"); void gl.offsetWidth; gl.classList.add("pop"); }
    if (!gname) gl.innerHTML = "";
    el._k = v.kind;
    if (past) { $("lv-saved").innerHTML = G("clock") + hhmm(s.past.time) + (s.past.retried ? ", checked again" : s.past.pending ? ", waiting for bank" : ""); return v; }
    if (v.final && !s.logId) logAdd(s, v);
    if (v.final && !s.saved) save(s, v);
    var sv = $("lv-saved");
    sv.innerHTML = v.final && s.saved ? G(v.amount == null ? "warning" : v.kind === "bad" ? "ledger" : "check") + (v.amount == null ? (v.kind === "warn" && s.bank && s.bank.reason === "unavailable" ? "Waiting for bank" : "Not saved") : v.kind === "bad" ? "Kept as rejected" : "Saved") : "";
    if (v.final && !closeTimer) closeTimer = setTimeout(dismiss, 4000);
    return v;
  }
  // Attach this transfer to an open order of the same total.
  $("lv-offers").addEventListener("click", function (e) {
    var b = e.target.closest("[data-oid]"); e.stopPropagation(); if (!b || !shown) return;
    var s = shown, o = orderById(b.getAttribute("data-oid")); if (!o) return;
    clearTimeout(closeTimer); closeTimer = setTimeout(dismiss, 4000);
    s.order = o; s.attachTo = o;
    if (s.entryId) { attach(o, s.entryId, s.status === "confirmed"); renderLedger(); }
    if (s.logId) logPatch(s.logId, { order: o.n, orderLine: "Order #" + o.n + ", " + baht(o.total) });
    draw(s);
  });
  function dismiss() {
    clearTimeout(closeTimer); closeTimer = 0;
    var el = $("live-verdict"); el.classList.remove("in");
    if (shown) { done[shown.text] = inView[shown.text] = Date.now(); }
    var back = shown && shown.order && shown.status === "confirmed";
    shown = null; $("lv-offers").innerHTML = "";
    setTimeout(function () { el.hidden = true; el._k = null; document.body.classList.remove("verdict-on"); busy = false; if (stream) hintOn(); if (back) location.hash = "#payments"; }, 150);
  }
  $("live-verdict").addEventListener("click", function (e) { if (e.target.id !== "lv-item") dismiss(); });
  $("lv-item").addEventListener("click", function (e) { e.stopPropagation(); clearTimeout(closeTimer); closeTimer = setTimeout(dismiss, 4000); });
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
    if (v.amount == null) { if (v.kind !== "bad") { $("lv-sub").textContent = "Amount not read. " + (v.sub || ""); enqueue(s, v, null); } return; }
    if (v.kind === "bad") { var key = s.text || ("img" + Date.now()); if (logged[key]) return; logged[key] = 1; }
    if (s.fp && r.ref && v.status !== "rejected" && !s.demo) { var m = prints(); if (!m[r.ref]) { m[r.ref] = s.fp; localStorage.setItem(FPKEY, JSON.stringify(m)); } }
    s.status = v.status;
    if (s.ctx && v.kind === "good") { s.order = s.ctx; setCtx(null); $("expect").value = ""; }
    var when = slipTime(read.date, read.time) || (s.facts && s.facts.time ? recent(s.facts.time) : undefined);
    var sender = read.senderName || (s.facts && s.facts.sender) || null;
    Ledger.add({ type: "income", amount: v.amount, bank: r.bank || null, ref: r.ref || null, status: v.status, time: when }).then(function (entry) {
      s.entryId = entry.id;
      var meta = { forensics: s.fx && !s.fx.unavailable ? { verdict: s.fx.verdict, flags: s.fx.flags || [] } : null, senderName: sender, receiver: read.receiverName || null, source: window.Bank ? Bank.source() : "demo", simulated: !!(s.bank && s.bank.simulated) };
      // What the slip said and each check, for the Ledger detail.
      meta.slip = { senderName: sender, senderBank: read.bankName || (r.bank && Slip.BANKS[r.bank]) || null, receiverName: read.receiverName || null, amount: read.amount != null ? Number(read.amount) : null, date: read.date || null, time: read.time || null, ref: r.ref || null };
      meta.checks = v.rows.map(function (x) { return { label: x.label, state: x.state || null, text: x.text || null }; });
      if (!s.order && !s.ctx && s.sale) Object.assign(meta, { itemName: s.sale.itemName, qty: s.sale.qty, mismatch: s.sale.mismatch, menuPrice: s.sale.menuPrice, paidAt: read.time || "unknown" });
      Sales.put(entry.id, meta);
      var o = s.order || s.attachTo || (v.kind === "warn" ? s.ctx : null);
      if (o && v.kind !== "bad") attach(o, entry.id, v.kind === "good");
      if (s.logId) logPatch(s.logId, { entryId: entry.id });
      enqueue(s, v, entry.id, when);
      if (s.order && shown === s) draw(s);
      if (pendingRefs[r.ref] === s) delete pendingRefs[r.ref];
      renderLedger();
      if (s.onSaved) s.onSaved(entry);
      // An uploaded photo keeps its image as payment proof too (the scanner stores its own capture).
      else if (s.file && s.file instanceof Blob && core.keepImage) core.keepImage(s.file, entry.id, v);
    });
  }

  // QR checks and the bank lookup first (fast), then the model reads the same frame. pendingRefs covers the gap before saving.
  var pendingRefs = {};
  function run(text, fp, file, live, slipOnly, opts) {
    var r = Slip.parse(text), s = Object.assign({ text: text, r: r, fp: fp, file: file, expect: amount(), slipOnly: !!slipOnly, ctx: orderCtx() }, opts || {});
    if (s.ctx) s.expect = s.ctx.total;
    if (!r.slip && live) { busy = false; return null; }
    shown = s;
    s.demo = !!(r.slip && isDemo(r.ref));
    if (r.ok && !s.demo) {
      var p = pendingRefs[r.ref];
      s.used = Ledger.hasRef(r.ref) || (p && p !== s ? { time: p.at } : null);
      // Edited applies to chosen photo files only (see the fingerprint note above).
      var seen = prints()[r.ref]; s.edited = !!(fp && seen && seen !== fp);
      if (!s.used && !s.edited) { s.at = new Date().toISOString(); pendingRefs[r.ref] = s; }
    }
    var bad = r.slip && !s.demo && (!r.ok || s.used || s.edited);
    if (r.slip || s.scanner) draw(s);
    var off = navigator.onLine === false;
    var bank = s.demo ? Promise.resolve().then(function () { s.bank = { confirmed: true }; }) : r.ok && !bad ? (off ? Promise.reject(new Error("offline")) : within(confirmSlip({ bank: r.bank, ref: r.ref, amount: s.expect, payload: text }), LIMIT)).then(function (b) {
      s.bank = b; if (b.confirmed) return demoFacts(r).then(function (f) { s.facts = f; });
    }).catch(function () { s.bank = { confirmed: false, reason: "unavailable" }; }) : Promise.resolve();
    bank.then(function () { if (shown === s && !bad) draw(s); });
    var look = file && !bad ? (off ? Promise.reject(new Error("offline")) : within(Vision.read("sale", file, { menu: Menu.names() }), LIMIT)).catch(function () { return "failed"; }) : Promise.resolve("failed");
    if (s.fromPrint && !r.slip) bank = look.then(function (x) { return fromPrint(s, x); });
    var fx = window.SlipForensics && file && !bad && !s.demo ? (s.fxPending = true, within(Promise.resolve().then(function () { return SlipForensics.check(file, { slip: r, payload: text }); }), 6500).catch(function () { return { unavailable: true }; }).then(function (x) {
      s.fx = x || { unavailable: true }; s.fxPending = false; if (shown === s && s.read) draw(s);
    })) : Promise.resolve();
    Promise.all([bank, look, fx]).then(function (a) {
      s.read = a[1] || "failed";
      if (bad) s.file = null;
      if (shown === s) draw(s); else if (!s.saved && !s.discarded && !(s.scanner && judge(s).kind === "warn" && !s.allowSave)) save(s, judge(s));
    });
    return s;
  }

  // No readable code: the printed reference stands in for it, then the same reuse check and bank step.
  function fromPrint(s, x) {
    var sl = x && x !== "failed" ? x.slip || {} : null;
    if (sl && sl.amount == null && !sl.reference) { s.notSlip = true; s.read = x; if (shown === s) draw(s); return; }
    var ref = sl ? String(sl.reference || "").replace(/^\s*ref\.?\s*/i, "").replace(/[^0-9A-Za-z*]/g, "") : "";
    if (!ref || /\*/.test(ref) || ref.length < 8) return;
    var r = s.r = { ok: true, slip: true, fromPrint: true, bank: Slip.bankCode(sl.bankName) || null, ref: ref };
    if (isDemo(ref)) { s.demo = true; s.read = x; s.bank = { confirmed: true }; s.fx = null; s.fxPending = false; if (shown === s) draw(s); return; }
    var p = pendingRefs[ref];
    s.used = Ledger.hasRef(ref) || (p && p !== s ? { time: p.at } : null);
    if (s.used) return;
    s.at = new Date().toISOString(); pendingRefs[ref] = s; s.read = x;
    s.bankPending = true; if (shown === s) draw(s);
    return within(confirmSlip({ bank: r.bank, ref: ref, amount: s.expect, payload: null }), LIMIT).then(function (b) {
      s.bank = b; if (b.confirmed) return demoFacts(r).then(function (f) { s.facts = f; });
    }).catch(function () { s.bank = { confirmed: false, reason: "unavailable" }; }).then(function () { s.bankPending = false; });
  }

  // Retry queue: an amber result whose bank lookup or slip read failed is checked again when online.
  function enqueue(s, v, entryId, when) {
    var needBank = !!(s.bank && s.bank.reason === "unavailable"), needRead = s.read === "failed" && !!s.file;
    if (v.kind !== "warn" || !(needBank || needRead) || s.retryOf) return;
    var it = { id: s.logId, logId: s.logId, entryId: entryId, text: s.text, manual: s.manual || null, bank: s.r.bank || null, ref: s.r.ref || null, expect: s.expect, slipOnly: s.slipOnly,
      orderId: (s.order || s.attachTo || s.ctx || {}).id || null, read: s.read !== "failed" ? s.read : null, time: when || new Date().toISOString(), img: null };
    var put = function () { var q = queue().filter(function (x) { return x.id !== it.id; }); q.push(it); queuePut(q); if (s.logId) logPatch(s.logId, { pending: true }); };
    if (!needRead) return put();
    var c = document.createElement("canvas"), img = new Image(), url = URL.createObjectURL(s.file);
    img.onload = function () { var k = Math.min(1, 1000 / Math.max(img.width, img.height)); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url); it.img = c.toDataURL("image/jpeg", 0.7); put(); };
    img.onerror = function () { URL.revokeObjectURL(url); put(); };
    img.src = url;
  }
  function usedExcept(ref, own) { return ref ? Ledger.all().filter(function (e) { return e.ref === ref && e.status !== "rejected" && e.id !== own && !(Sales.get(e.id) || {}).replacedBy; })[0] || null : null; }
  var retrying = false;
  function retryAll() {
    if (retrying || navigator.onLine === false) return;
    var q = queue(); if (!q.length) return;
    retrying = true;
    var step = function (i) { if (i >= q.length) { retrying = false; pendBadge(); return; } retryOne(q[i]).then(function () { step(i + 1); }, function () { step(i + 1); }); };
    step(0);
  }
  function retryOne(it) {
    var r = it.manual ? { ok: true, slip: true, bank: it.bank, ref: it.ref } : Slip.parse(it.text);
    var s = { text: it.text, r: r, expect: it.expect, slipOnly: it.slipOnly, ctx: it.orderId ? orderById(it.orderId) : null, read: it.read || "failed", file: it.img ? true : null, manual: it.manual, retryOf: it };
    if (s.ctx && s.ctx.status === "done" && s.ctx.entryId !== it.entryId) s.ctx = null;
    s.used = usedExcept(r.ref, it.entryId);
    var ask = it.manual && !it.ref ? confirmSlip.byTail(it.manual, it.expect) : confirmSlip({ bank: r.bank, ref: r.ref, amount: it.expect, payload: it.manual ? null : it.text });
    var bank = s.used ? Promise.resolve() : within(ask, LIMIT).then(function (b) { s.bank = b; }, function () { s.bank = { confirmed: false, reason: "unavailable" }; });
    var look = !it.read && it.img ? within(fetch(it.img).then(function (x) { return x.blob(); }).then(function (bl) { return Vision.read("sale", bl, { menu: Menu.names() }); }), LIMIT).then(function (x) { s.read = x; it.read = x; }, function () {}) : Promise.resolve();
    return Promise.all([bank, look]).then(function () {
      if ((s.bank && s.bank.reason === "unavailable") || (s.read === "failed" && it.img)) { var q = queue(); q.forEach(function (x) { if (x.id === it.id) x.read = it.read; }); queuePut(q); return; }
      if (s.read === "failed") s.file = null;
      var v = judge(s);
      queuePut(queue().filter(function (x) { return x.id !== it.id; }));
      if (it.logId) logPatch(it.logId, Object.assign(snap(v, s), { pending: false, retried: true }));
      if (v.status === "unconfirmed" || v.amount == null) return;
      return Ledger.add({ type: "income", amount: v.amount, bank: r.bank || null, ref: r.ref || null, status: v.status, time: it.time }).then(function (entry) {
        if (it.entryId) { var m = Object.assign({}, Sales.get(it.entryId) || {}); Sales.put(it.entryId, { removed: true, replacedBy: entry.id }); delete m.removed; Sales.put(entry.id, m); }
        if (s.ctx && v.status === "confirmed") attach(s.ctx, entry.id, true);
        if (it.logId) logPatch(it.logId, { entryId: entry.id });
        renderLedger();
      });
    });
  }
  window.addEventListener("online", retryAll);
  setInterval(retryAll, 30000);

  // Pending count on the Payments tab, and the Checks button over the viewfinder.
  var tab = document.querySelector('nav.tabs a[data-tab="payments"]'), pend = document.createElement("b");
  pend.className = "vf-pend"; pend.hidden = true; if (tab) tab.appendChild(pend);
  var checksBtn = document.createElement("button");
  checksBtn.id = "sg-checks"; checksBtn.className = "sg-btn"; checksBtn.type = "button"; $("cam").appendChild(checksBtn);
  function pendBadge() {
    var n = queue().length; pend.hidden = !n; pend.textContent = n; pend.setAttribute("aria-label", n + " waiting for the bank");
    checksBtn.innerHTML = G("list") + "<span>Checks</span>" + (n ? '<b class="vf-pend in">' + n + "</b>" : "");
  }

  // Checks: every verdict, newest first, with today's count. Tapping one shows its verdict again.
  var ck = document.createElement("div");
  ck.className = "sg-checks"; ck.id = "checks"; ck.hidden = true; ck.setAttribute("role", "dialog"); ck.setAttribute("aria-label", "Checks"); $("cam").appendChild(ck);
  var KIND = { good: ["tick", "Confirmed"], warn: ["pause", "Not confirmed"], bad: ["stop", "Stopped"] };
  function renderChecks() {
    if (ck.hidden) return;
    var l = logAll().slice().reverse(), day = new Date().toDateString(), td = l.filter(function (e) { return new Date(e.time).toDateString() === day; });
    var stopped = td.filter(function (e) { return e.kind === "bad"; }).length, waiting = queue().length;
    ck.innerHTML = '<div class="ck-head"><div><h2>Checks</h2><p>' + td.length + " checked, " + stopped + " stopped" + (waiting ? ", " + waiting + " waiting for the bank" : "") + '</p></div><button class="sg-btn" id="ck-close" type="button" aria-label="Close">' + XMARK + "</button></div>" +
      (l.length ? '<div class="ck-list">' + l.map(function (e) {
        var k = KIND[e.kind] || ["info", e.title];
        return '<button class="ck-row ' + e.kind + '" type="button" data-cid="' + e.id + '"><span class="ck-mark">' + G(k[0], 22) + '</span><span class="ck-m">' + (e.amount != null ? baht(e.amount) : "No amount") + (e.order ? " <i>#" + e.order + "</i>" : "") +
          "<small>" + hhmm(e.time) + ", " + esc(e.pending ? "Waiting for bank" : e.fail || (e.kind === "good" ? e.extra : e.sub) || k[1]) + "</small></span><em>" + k[1] + (e.retried ? "<small>Checked again</small>" : "") + "</em></button>";
      }).join("") + "</div>" : '<p class="empty">No checks yet</p>');
  }
  checksBtn.addEventListener("click", function () { ck.hidden = false; busy = true; renderChecks(); });
  ck.addEventListener("click", function (e) {
    if (e.target.closest("#ck-close")) { ck.hidden = true; busy = false; if (stream) hintOn(); return; }
    var b = e.target.closest("[data-cid]"); if (!b) return;
    var c = logAll().filter(function (x) { return x.id === b.getAttribute("data-cid"); })[0]; if (!c) return;
    shown = null; paint(Object.assign({ final: true }, c), { past: c });
    if (core.onPast) core.onPast(c);
  });

  // Manual check: no slip code visible. The last 4 to 6 characters of the reference and the amount, against the bank.
  var man = document.createElement("div");
  man.innerHTML = '<div class="panel-head" style="margin-top:14px"><h2>' + G("search") + 'No slip code</h2></div>' +
    '<div class="sg-man"><input id="man-ref" type="text" autocomplete="off" autocapitalize="characters" maxlength="6" placeholder="Last 4 to 6 of ref" aria-label="Last 4 to 6 characters of the reference">' +
    '<input id="man-amt" type="text" inputmode="decimal" autocomplete="off" placeholder="฿ amount" aria-label="Amount"></div>' +
    '<button class="pill-act" id="man-go" type="button" style="width:100%;margin-top:10px">' + G("bank") + 'Check with bank</button><p class="sg-man-err" id="man-err" hidden></p>';
  $("slip-only").appendChild(man);
  $("man-go").addEventListener("click", function () {
    var tail = $("man-ref").value.toUpperCase().replace(/[^0-9A-Z]/g, ""), amt = parseFloat(String($("man-amt").value).replace(/[,฿\s]/g, "")), err = $("man-err");
    if (tail.length < 4 || tail.length > 6 || !(amt > 0)) { err.hidden = false; err.textContent = tail.length < 4 || tail.length > 6 ? "Enter 4 to 6 characters of the reference" : "Enter the amount"; return; }
    err.hidden = true; busy = true;
    var s = { text: "", manual: tail, r: { ok: true, slip: true, bank: null, ref: null }, expect: amt, slipOnly: true, read: null, file: null, ctx: orderCtx() };
    if (s.ctx && Math.abs(s.ctx.total - amt) > 0.004) s.ctx = null;
    shown = s; draw(s);
    var ask = navigator.onLine === false ? Promise.reject(new Error("offline")) : within(confirmSlip.byTail(tail, amt), LIMIT);
    ask.then(function (b) {
      s.bank = b;
      if (b.ref) { s.r = { ok: true, slip: true, bank: b.bank, ref: b.ref }; s.used = Ledger.hasRef(b.ref); if (s.used) s.bank = null; }
    }, function () { s.bank = { confirmed: false, reason: "unavailable" }; }).then(function () {
      s.read = "failed"; if (shown === s) draw(s); else if (!s.saved) save(s, judge(s));
      $("man-ref").value = ""; $("man-amt").value = "";
    });
  });

  // Ledger
  var STATUS = { confirmed: ["Bank confirmed", "tag later pos"], unconfirmed: ["Not confirmed", "tag large"], rejected: ["Rejected", "tag over"], manual: ["Manual", "tag later"] };

  function renderLedger() {
    var list = Ledger.all(), today = new Date().toDateString();
    // Real transactions only: bank-confirmed transfers and costs. till.js lists the rest behind one row.
    var counts = function (e) { var m = Sales.get(e.id) || {}; return !m.removed && (e.type === "cost" || e.status === "confirmed"); };
    var td = list.filter(function (e) { return new Date(e.time).toDateString() === today && counts(e); });
    var sum = function (a) { return a.reduce(function (s, e) { return s + e.amount; }, 0); };
    var inc = sum(td.filter(function (e) { return e.type === "income" && e.status === "confirmed"; }));
    var unc = sum(td.filter(function (e) { return e.type === "income" && e.status === "unconfirmed"; }));
    var out = td.filter(function (e) { return e.type === "cost"; }).reduce(function (s, e) { return s + e.amount; }, 0);
    $("l-net").textContent = baht(inc - out); $("l-net").className = "headline " + (inc - out < 0 ? "bad" : "");
    $("l-in").textContent = baht(inc) + " confirmed"; $("l-out").textContent = baht(out) + " costs";
    if (!$("close-day").hidden) renderClose();
    if (!list.length) { $("l-list").innerHTML = '<p class="empty">No payments checked yet</p>'; return; }
    var days = {}, order = [];
    list.filter(counts).reverse().forEach(function (e) {
      var d = new Date(e.time).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
      if (!days[d]) { days[d] = []; order.push(d); }
      days[d].push(e);
    });
    $("l-list").innerHTML = order.map(function (d) {
      return '<div class="day"><span>' + d + '</span></div><div class="group glass">' + days[d].map(function (e) {
        var s = STATUS[e.status] || STATUS.manual, cost = e.type === "cost";
        var sm = Sales.get(e.id) || {}, what = sm.items && sm.items.length ? sm.items.map(function (i) { return i.name + (i.qty > 1 ? " x" + i.qty : ""); }).join(", ") : sm.itemName ? sm.itemName + (sm.qty > 1 ? " x" + sm.qty : "") : (e.bank && Slip.BANKS[e.bank]) || (cost ? "Cost" : "Income");
        return '<div class="item" data-eid="' + e.id + '"><div class="row"><span class="mark">' + (cost ? "C" : "I") + '</span><div class="m">' + hhmm(e.time) + '<small>' +
          esc(what) + '<span class="' + s[1] + '">' + (sm.removed ? "Removed" : e.status === "confirmed" && sm.source === "easyslip" ? "Bank confirmed" : e.status === "confirmed" && sm.simulated ? "Bank confirmed" : s[0]) + '</span></small></div><div class="a">' + (cost ? "-" : "") + baht(e.amount) + '</div></div></div>';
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
    var rows = [["receipt", "Sales", String(sales.length)], ["bank", "Checked by the bank", baht(inc)], ["pause", "Income not confirmed", baht(unc)], ["cost", "Costs", baht(out)], ["chart", "Net", baht(inc - out)]];
    if (top.length) { rows.push(["dish", "Top items", ""]); top.forEach(function (n) { rows.push(["dish", esc(n), "x" + tally[n]]); }); } else rows.push(["dish", "Top items", "None"]);
    box.innerHTML = '<div class="panel-head"><h2>' + G("close-day", 24) + 'Today</h2></div><dl class="detail-rows">' + rows.map(function (r) { return "<div><dt>" + G(r[0]) + "<span>" + r[1] + "</span></dt><dd>" + r[2] + "</dd></div>"; }).join("") + "</dl>" +
      '<div class="panel-head" style="margin-top:16px"><h2>' + G("warning", 24) + 'Exceptions</h2><span>' + ex.length + "</span></div>" +
      (ex.length ? '<div class="group glass">' + ex.map(function (e) {
        var m = meta(e);
        return '<div class="cd-ex"><div class="cd-ex-top">' + G("receipt", 24) + "<div>" + baht(e.amount) + " " + esc(m.itemName || "") + "<small>" + hhmm(e.time) + '<span class="tag over">' + why(e) + '</span></small></div></div>' +
          '<div class="detail-acts"><button class="pill-act" data-keep="' + e.id + '" type="button">' + G("check") + 'Keep</button><button class="pill-act" data-drop="' + e.id + '" type="button">' + G("trash") + 'Remove</button></div></div>';
      }).join("") + "</div>" : '<p class="empty">' + G("check", 24) + ' None</p>');
  }
  // Rows other files add to Close day get a glyph too.
  new MutationObserver(function () {
    $("close-day").querySelectorAll("dt").forEach(function (dt) {
      if (dt.querySelector(".glyph") || !G("info")) return;
      dt.innerHTML = G("info") + "<span>" + dt.innerHTML + "</span>";
    });
  }).observe($("close-day"), { childList: true, subtree: true });
  $("l-close").addEventListener("click", function () { var b = $("close-day"); b.hidden = !b.hidden; if (!b.hidden) { renderClose(); b.scrollIntoView({ block: "start" }); } });
  $("close-day").addEventListener("click", function (e) {
    var bt = e.target.closest("[data-keep],[data-drop]"); if (!bt) return;
    var k = bt.getAttribute("data-keep"), d = bt.getAttribute("data-drop");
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

  // Hooks for the scanner (scanner.js): it owns the live camera view; every rule above stays here.
  Object.assign(core, {
    video: video, run: run, judge: judge, start: start, stop: stop, stream: function () { return stream; }, setBusy: function (b) { busy = b; },
    commit: function (s) { s.allowSave = true; if (!s.saved) save(s, judge(s)); },
    discard: function (s) { s.discarded = true; },
    finish: function (s) { if (shown === s) shown = null; if (s && s.text) done[s.text] = inView[s.text] = Date.now(); busy = false; },
    recentlyDone: recentlyDone, orderCtx: orderCtx, setCtx: setCtx, orderById: orderById, fakeStream: fake ? fakeStream : null,
    offers: function (v, s) { return !s.ctx && !s.order && v.final && v.kind !== "bad" && v.amount != null && window.Orders ? Orders.all().filter(function (o) { return (o.status === "open" || (o.status === "paid" && o.method === "unchecked")) && Math.abs(o.total - v.amount) < 0.005; }) : []; },
    attachTo: function (s, oid) { var o = orderById(oid); if (!o) return; s.order = o; s.attachTo = o; if (s.entryId) { attach(o, s.entryId, s.status === "confirmed"); renderLedger(); } if (s.logId) logPatch(s.logId, { order: o.n, orderLine: "Order #" + o.n + ", " + baht(o.total) }); draw(s); },
    openChecks: function () { ck.hidden = false; busy = true; renderChecks(); },
    renderLedger: renderLedger, baht: baht, esc: esc, G: G
  });

  window.addEventListener("hashchange", function () { if (location.hash !== "#payments") setCtx(null); onRoute(); }); onRoute();
  renderLedger(); pendBadge(); retryAll();
})();
