// Customer screen (decision 39): the customer orders, pays the exact-amount QR and shows the slip to the front camera, all on one screen.
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var OK = "orders", NUM = "vendor.promptpay", NAME = "vendor.name.v1", DEFAULT_NUM = "0952492302", PIN = "kiosk.pin";
  var Q = new URLSearchParams(location.search), IDLE = (Number(Q.get("idle")) || 90) * 1000, WARN = 10000;
  var baht = function (n) { n = Math.round(Number(n) * 100) / 100; return "฿" + n.toLocaleString("en-GB", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 }); };
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };
  var load = function (k, d) { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } };
  var G = function (n, z) { return window.Glyph ? Glyph.svg(n, z || 22) : ""; };
  var hhmm = function (t) { return new Date(t).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }); };
  var sumOf = function (items) { return Math.round(items.reduce(function (s, i) { return s + i.price * i.qty; }, 0) * 100) / 100; };
  var itemsLine = function (items) { return items.map(function (i) { return (i.qty > 1 ? i.qty + " " : "") + i.name; }).join(", "); };
  var stall = function () { return localStorage.getItem(NAME) || "Order here"; };
  var payNum = function () { return localStorage.getItem(NUM) || DEFAULT_NUM; };

  // Orders: the same store the Till reads, with source "kiosk" and kiosk: { state: waiting|needs|paid, reason?, imageId?, rows?, ref? }.
  var Orders = {
    all: function () { return load(OK, []); },
    set: function (l) { localStorage.setItem(OK, JSON.stringify(l)); },
    get: function (id) { return Orders.all().filter(function (o) { return o.id === id; })[0] || null; },
    nextN: function () { var d = new Date().toDateString(); return Orders.all().filter(function (o) { return new Date(o.time).toDateString() === d; }).reduce(function (m, o) { return Math.max(m, o.n || 0); }, 0) + 1; },
    patch: function (id, p) { var l = Orders.all(); l.forEach(function (o) { if (o.id === id) { if (p.kiosk) p.kiosk = Object.assign({}, o.kiosk, p.kiosk); Object.assign(o, p); } }); Orders.set(l); }
  };

  Orders.open = function () { return Orders.all().filter(function (o) { return o.status === "open"; }); };
  window.Orders = window.Orders || Orders;

  var cart = [], order = null, scanner = null, busyRef = {};

  // State 1: order
  function drawMenu() {
    var out = Menu.soldOut(), menu = Menu.get().filter(function (m) { return m.name && Number(m.price) > 0; });
    var q = {}; cart.forEach(function (l) { q[l.name] = l.qty; });
    $("ks-stall").textContent = stall();
    $("ks-no").textContent = "Order #" + (order ? order.n : Orders.nextN());
    $("ks-menu").innerHTML = Menu.cats().map(function (c) {
      var list = menu.filter(function (m) { return Menu.cat(m) === c; }); if (!list.length) return "";
      return '<h2 class="ks-cat">' + esc(c) + '</h2><div class="ks-tiles">' + list.map(function (m) {
        var off = out.indexOf(m.name) >= 0, n = q[m.name] || 0;
        return '<button class="ks-tile' + (n ? " on" : "") + (off ? " out" : "") + '" type="button" data-dish="' + esc(m.name) + '"' + (off ? ' disabled' : "") + ">" +
          '<span class="ks-tile-name">' + esc(m.name) + (m.nameEn ? "<small>" + esc(m.nameEn) + "</small>" : "") + "</span>" +
          '<span class="ks-tile-price">' + (off ? "Sold out" : baht(m.price)) + "</span>" + (n ? '<span class="ks-tile-n">' + n + "</span>" : "") + "</button>";
      }).join("") + "</div>";
    }).join("");
    drawCart();
  }
  function drawCart() {
    var t = sumOf(cart);
    $("ks-lines").innerHTML = cart.length ? cart.map(function (l) {
      return '<div class="ks-line"><span class="ks-line-name">' + esc(l.name) + "<small>" + baht(l.price * l.qty) + "</small></span>" +
        '<span class="ks-step"><button type="button" data-dec="' + esc(l.name) + '" aria-label="One fewer ' + esc(l.name) + '">' + G("remove", 26) + "</button>" +
        '<b>' + l.qty + '</b><button type="button" data-inc="' + esc(l.name) + '" aria-label="One more ' + esc(l.name) + '">' + G("add", 26) + "</button></span></div>";
    }).join("") : '<p class="ks-empty">Tap a dish to start</p>';
    $("ks-pay").disabled = !cart.length;
    $("ks-pay").textContent = cart.length ? "Pay " + baht(t) : "Pay";
  }
  function add(name, d) {
    var l = cart.filter(function (x) { return x.name === name; })[0];
    if (l) l.qty += d; else if (d > 0) cart.push({ name: name, price: Menu.price(name), qty: 1 });
    cart = cart.filter(function (x) { return x.qty > 0; });
    drawMenu();
  }
  $("ks-menu").addEventListener("click", function (e) { var t = e.target.closest("[data-dish]"); if (t && !t.disabled) add(t.dataset.dish, 1); });
  $("ks-lines").addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b) return;
    add(b.dataset.inc || b.dataset.dec, b.dataset.inc ? 1 : -1);
  });

  function show(state) {
    document.body.dataset.state = state;
    ["order", "paynow", "result"].forEach(function (s) { $("ks-" + s).hidden = s !== state; });
    $("ks-over").hidden = state === "result";
    window.scrollTo(0, 0); if (typeof poke === "function") poke();
  }

  // State 2: pay and show. The order is saved as open the moment this screen starts.
  function drawQr(payload) {
    var q = qrcode(0, "M"); q.addData(payload); q.make();
    var n = q.getModuleCount(), cell = Math.max(4, Math.floor(760 / (n + 8))), size = cell * (n + 8), c = $("ks-qr"), x = c.getContext("2d");
    c.width = c.height = size; c.dataset.payload = payload;
    x.fillStyle = "#fff"; x.fillRect(0, 0, size, size); x.fillStyle = "#000";
    for (var r = 0; r < n; r++) for (var k = 0; k < n; k++) if (q.isDark(r, k)) x.fillRect((k + 4) * cell, (r + 4) * cell, cell, cell);
  }
  $("ks-pay").addEventListener("click", function () {
    if (!cart.length) return;
    var items = cart.map(function (l) { return { name: l.name, price: l.price, qty: l.qty }; }), l = Orders.all();
    order = { id: "o" + Date.now().toString(36), n: Orders.nextN(), time: new Date().toISOString(), items: items, total: sumOf(items), status: "open", source: "kiosk", kiosk: { state: "waiting" } };
    l.push(order); Orders.set(l);
    drawQr(PromptPay.build({ mobile: payNum(), amount: order.total }));
    $("ks-total").textContent = baht(order.total);
    $("ks-meta").textContent = "Order #" + order.n + ", " + itemsLine(items);
    $("ks-no").textContent = "Order #" + order.n;
    show("paynow"); mountCam();
  });
  $("ks-back").addEventListener("click", function () {
    var o = order && Orders.get(order.id);
    if (o && o.status === "open") Orders.set(Orders.all().filter(function (x) { return x.id !== o.id; }));
    stopCam(); order = null; show("order"); drawMenu();
  });

  function setState(s) {
    var t = s.phase === "checking" ? "Checking your slip" : s.phase === "tracking" || s.phase === "locked" ? "Hold still" : "";
    $("ks-state").textContent = t;
    if (/denied|blocked|NotAllowed|no.camera/i.test((s.reason || "") + " " + (s.hint || ""))) noCam();
  }
  function noCam() {
    stopCam(); document.body.classList.add("ks-nocam");
    $("ks-hint").textContent = "Show your slip to the seller";
    $("ks-state").textContent = "";
    if (order) Orders.patch(order.id, { kiosk: { state: "needs", reason: "camera off, check the slip by hand" } });
  }
  function mountCam() {
    document.body.classList.remove("ks-nocam");
    $("ks-hint").textContent = "Pay with your bank app, then hold your slip up to the camera";
    $("ks-state").textContent = "";
    if (camPerm === "denied") { noCam(); return; }
    var S = window.SlipScanner || StandIn;
    try { scanner = S.mount($("ks-cam"), { facing: "user", compact: true, expected: { orderId: order.id, amount: order.total }, onState: setState, onResult: onResult }); }
    catch (e) { noCam(); }
  }
  function stopCam() { if (scanner) { try { scanner.stop(); } catch (e) {} scanner = null; } $("ks-cam").innerHTML = ""; }

  // Camera refused: the QR stays, and the customer shows the slip to the seller.
  var camPerm = "", md = navigator.mediaDevices;
  if (md && md.getUserMedia) { var gum = md.getUserMedia.bind(md); md.getUserMedia = function (c) { return gum(c).catch(function (e) { if (document.body.dataset.state === "paynow") noCam(); throw e; }); }; }
  if (navigator.permissions && navigator.permissions.query) navigator.permissions.query({ name: "camera" }).then(function (p) {
    camPerm = p.state; p.onchange = function () { camPerm = p.state; if (camPerm === "denied" && document.body.dataset.state === "paynow") noCam(); };
  }, function () {});

  // State 3: result in place.
  var backT = 0;
  function onResult(r) {
    var o = order && Orders.get(order.id); if (!o) return;
    var proof = { imageId: r.imageId || null, rows: r.rows || [], ref: r.ref || null };
    var mine = r.entry && o.entryId === r.entry.id && o.status === "done";
    if (r.verdict === "green" && (o.status === "open" || mine) && Math.abs((r.amount != null ? r.amount : o.total) - o.total) < 0.005 && !(r.ref && busyRef[r.ref])) {
      if (r.ref) busyRef[r.ref] = 1;
      var meta = { itemName: o.items.length === 1 ? o.items[0].name : o.items.map(function (i) { return i.name + (i.qty > 1 ? " x" + i.qty : ""); }).join(", "), qty: o.items.length === 1 ? o.items[0].qty : 1,
        items: o.items, order: o.id, orderChecked: true, kiosk: true, source: window.Bank ? Bank.source() : "demo", senderName: r.senderName || null, proof: proof };
      var saved = r.entry && r.entry.id ? Promise.resolve(r.entry) : Ledger.add({ type: "income", amount: o.total, bank: r.bank || null, ref: r.ref || null, status: "confirmed" });
      saved.then(function (entry) {
        Sales.put(entry.id, meta);
        Orders.patch(o.id, { status: "done", method: "bank", paidAt: new Date().toISOString(), entryId: entry.id, kiosk: { state: "paid", imageId: proof.imageId, rows: proof.rows, ref: proof.ref } });
        localStorage.setItem("till.justPaid", o.id);
      });
      stopCam();
      result("good", "Paid, order #" + o.n, r.source === "easyslip" ? "" : "Bank confirmed", itemsLine(o.items), "Thank you");
      backT = setTimeout(reset, 5000);
      return;
    }
    // Amber and red keep the order open for the vendor; an unconfirmed entry the scanner saved is set aside so accepting it is not counted twice.
    if (r.entry && r.entry.id) { Sales.put(r.entry.id, { removed: true, replacedBy: "kiosk" }); Orders.patch(o.id, { status: "open", entryId: null }); }
    if (r.verdict === "amber" && (!r.reason || /^not confirmed$/i.test(r.reason))) r.reason = navigator.onLine === false ? "No connection. The bank was not reached." : "The slip reads correctly. The bank has not confirmed it yet.";
    if (r.verdict === "amber") {
      Orders.patch(o.id, { kiosk: { state: "needs", reason: r.reason || "slip not confirmed", imageId: proof.imageId, rows: proof.rows, ref: proof.ref } });
      stopCam();
      result("warn", "Please show this screen to the seller", r.reason || "", "Order #" + o.n + ", " + baht(o.total), "", [["Try again", "retry", "reset"]]);
      return;
    }
    Orders.patch(o.id, { kiosk: { state: "needs", reason: r.reason || "payment not verified", imageId: proof.imageId, rows: proof.rows } });
    stopCam();
    result("bad", "Payment not verified", r.reason || "", "Order #" + o.n + ", " + baht(o.total), "", [["Try again", "retry", "reset"], ["Call the seller", "seller", "person"]]);
  }
  function result(kind, title, sub, items, foot, acts) {
    $("ks-result").dataset.kind = kind;
    $("ks-res-mark").innerHTML = G(kind === "good" ? "tick" : kind === "warn" ? "warning" : "close", 120);
    $("ks-res-title").textContent = title;
    $("ks-res-sub").textContent = sub;
    $("ks-res-items").textContent = items + (foot ? ". " + foot : "");
    $("ks-res-acts").innerHTML = (acts || []).map(function (a, i) { return '<button class="' + (i ? "pill-act" : "primary") + '" type="button" data-act="' + a[1] + '" data-glyph="' + a[2] + '">' + a[0] + "</button>"; }).join("");
    show("result");
  }
  $("ks-result").addEventListener("click", function (e) {
    var a = e.target.closest("[data-act]");
    if (a && a.dataset.act === "retry") { Orders.patch(order.id, { kiosk: { state: "waiting", reason: null } }); show("paynow"); mountCam(); return; }
    if (a && a.dataset.act === "seller") { result("warn", "The seller is on the way", "", "Order #" + order.n + ", " + baht(order.total), "", [["Try again", "retry", "reset"]]); return; }
    if ($("ks-result").dataset.kind === "good") reset();
  });

  // Next customer.
  function reset() {
    clearTimeout(backT); stopCam(); hideIdle();
    var o = order && Orders.get(order.id);
    if (o && o.status === "open" && o.kiosk && o.kiosk.state === "waiting") Orders.patch(o.id, { status: "cancelled" });
    cart = []; order = null; show("order"); drawMenu();
  }
  $("ks-over").addEventListener("click", reset);

  // Idle: 90 seconds with nothing touched starts a visible 10 second countdown, then starts over.
  var idleT = 0, tickT = 0, warnAt = 0;
  function busy() { return cart.length || document.body.dataset.state !== "order"; }
  function poke() {
    clearTimeout(idleT); hideIdle();
    if (busy() && !(document.body.dataset.state === "result" && $("ks-result").dataset.kind === "good")) idleT = setTimeout(warnIdle, IDLE - WARN);
  }
  function warnIdle() {
    warnAt = Date.now(); $("ks-idle").hidden = false;
    var step = function () { var s = Math.ceil((WARN - (Date.now() - warnAt)) / 1000); if (s <= 0) { reset(); return; } $("ks-idle-n").textContent = "Starting over in " + s + " s"; tickT = setTimeout(step, 250); };
    step();
  }
  function hideIdle() { clearTimeout(tickT); $("ks-idle").hidden = true; }
  ["pointerdown", "keydown"].forEach(function (ev) { document.addEventListener(ev, function () { setTimeout(poke, 0); }, true); });

  // Staff exit: hold the stall name, then the PIN.
  var holdT = 0, pin = "";
  $("ks-stall").addEventListener("pointerdown", function () { holdT = setTimeout(openPin, 800); });
  ["pointerup", "pointerleave", "pointercancel"].forEach(function (ev) { $("ks-stall").addEventListener(ev, function () { clearTimeout(holdT); }); });
  $("ks-stall").addEventListener("contextmenu", function (e) { e.preventDefault(); });
  $("ks-keys").innerHTML = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "del"].map(function (k) {
    return k ? '<button type="button" data-k="' + k + '"' + (k === "del" ? ' aria-label="Delete">' + G("back", 26) : ">" + k) + "</button>" : "<span></span>";
  }).join("");
  function dots() { $("ks-dots").textContent = "●".repeat(pin.length) + "○".repeat(4 - pin.length); }
  function openPin() { pin = ""; dots(); $("ks-pin-t").textContent = "Staff PIN"; var s = $("ks-pin"); s.hidden = false; requestAnimationFrame(function () { s.classList.add("in"); }); }
  function closePin() { var s = $("ks-pin"); s.classList.remove("in"); setTimeout(function () { s.hidden = true; }, 250); }
  $("ks-pin-x").addEventListener("click", closePin);
  $("ks-keys").addEventListener("click", function (e) {
    var b = e.target.closest("[data-k]"); if (!b) return;
    pin = b.dataset.k === "del" ? pin.slice(0, -1) : (pin + b.dataset.k).slice(0, 4); dots();
    if (pin.length < 4) return;
    if (pin === (localStorage.getItem(PIN) || "0000")) { stopCam(); location.href = "index.html#till"; return; }
    pin = ""; $("ks-pin-t").textContent = "Wrong PIN"; dots();
  });

  // Keep the screen on.
  var lock = null;
  function wake() { if (navigator.wakeLock && document.visibilityState === "visible") navigator.wakeLock.request("screen").then(function (l) { lock = l; }, function () {}); }
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible") wake(); });
  wake();

  // Stand-in for SlipScanner (ui/scanner.js) with the same contract, used until that file is loaded.
  var StandIn = {
    mount: function (el, opt) {
      var fake = Q.get("fakecam"); if (fake && fake.indexOf("session:") === 0) fake = sessionStorage.getItem(fake.slice(8));
      var video = document.createElement("video"), stream = null, raf = 0, last = 0, live = true, decoding = false, paused = false;
      video.muted = true; video.playsInline = true; video.setAttribute("playsinline", ""); video.className = "ks-video" + (fake ? "" : " mirror");
      el.innerHTML = ""; el.appendChild(video);
      var c = document.createElement("canvas"), cx = c.getContext("2d", { willReadFrequently: true });
      var native = null; try { if ("BarcodeDetector" in window) native = new BarcodeDetector({ formats: ["qr_code"] }); } catch (e) {}
      var emit = function (p, extra) { opt.onState(Object.assign({ phase: p, reason: null, hint: null }, extra || {})); };
      function fakeStream() {
        if (fake === "deny") return Promise.reject(Object.assign(new Error("denied"), { name: "NotAllowedError" }));
        var f = document.createElement("canvas"); f.width = 1280; f.height = 720;
        var x = f.getContext("2d"), img = new Image();
        var paint = function () { x.fillStyle = "#222"; x.fillRect(0, 0, f.width, f.height); if (img.complete && img.naturalWidth) { var k = Math.min(f.width / img.naturalWidth, f.height / img.naturalHeight), w = img.naturalWidth * k, h = img.naturalHeight * k; x.drawImage(img, (f.width - w) / 2, (f.height - h) / 2, w, h); } };
        img.src = fake; var timer = setInterval(paint, 33); paint();
        var s = f.captureStream(30), tr = s.getTracks()[0], end = tr.stop.bind(tr); tr.stop = function () { clearInterval(timer); end(); };
        return Promise.resolve(s);
      }
      var get = fake ? fakeStream() : navigator.mediaDevices && navigator.mediaDevices.getUserMedia ?
        navigator.mediaDevices.getUserMedia({ video: { facingMode: opt.facing || "user", width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false }) : Promise.reject(new Error("no camera"));
      get.then(function (s) {
        if (!live) { s.getTracks().forEach(function (t) { t.stop(); }); return; }
        stream = s; video.srcObject = s; video.play().catch(function () {}); emit("searching"); raf = requestAnimationFrame(tick);
      }, function (e) { emit("searching", { reason: e && e.name === "NotAllowedError" ? "denied" : "no camera" }); });
      function decode() {
        if (native) return native.detect(c).then(function (a) { return a.length ? a[0].rawValue : null; }, function () { return null; });
        var q = jsQR(cx.getImageData(0, 0, c.width, c.height).data, c.width, c.height, { inversionAttempts: "attemptBoth" });
        return Promise.resolve(q && q.data ? q.data : null);
      }
      function tick(t) {
        if (!live) return; raf = requestAnimationFrame(tick);
        if (paused || decoding || t - last < 120 || video.readyState < 2 || !video.videoWidth) return;
        last = t; decoding = true;
        var k = Math.min(1, 960 / Math.max(video.videoWidth, video.videoHeight)); c.width = Math.round(video.videoWidth * k); c.height = Math.round(video.videoHeight * k);
        cx.drawImage(video, 0, 0, c.width, c.height);
        decode().then(function (v) {
          decoding = false;
          if (!v || paused || !live) return;
          var r = Slip.parse(v); if (!r.slip) return;
          paused = true; emit("checking");
          var full = document.createElement("canvas"); full.width = video.videoWidth; full.height = video.videoHeight; full.getContext("2d").drawImage(video, 0, 0);
          full.toBlob(function (bl) { check(v, r, bl).then(function (res) { if (live) { emit("verdict"); opt.onResult(res); } }); }, "image/jpeg", 0.85);
        });
      }
      return {
        stop: function () { live = false; cancelAnimationFrame(raf); if (stream) stream.getTracks().forEach(function (t) { t.stop(); }); video.srcObject = null; },
        reset: function () { paused = false; emit("searching"); }
      };
      function check(text, r, blob) { return verify(text, r, blob, opt.expected); }
    },
    image: function (id) { return Ledger.proofGet(id); }
  };

  // The checks Verify makes, for one order: code intact, not used before, the bank, then the printed details.
  function within(p, ms) { return new Promise(function (ok, no) { var t = setTimeout(function () { no(new Error("timeout")); }, ms); p.then(function (x) { clearTimeout(t); ok(x); }, function (e) { clearTimeout(t); no(e); }); }); }
  function sameName(a, b) { var n = function (s) { return String(s).toLowerCase().replace(/^(mr|mrs|ms|miss)\.?\s+/, "").replace(/[\s.]/g, ""); }; var x = n(a), y = n(b), star = x.indexOf("*"); return x === y || (star > 0 && y.indexOf(x.slice(0, star)) === 0); }
  function verify(text, r, blob, exp) {
    var rows = [], row = function (l, s) { rows.push({ label: l, state: s }); }, n = exp && Orders.get(exp.orderId), want = exp ? exp.amount : null;
    var label = n ? "Order #" + n.n + " is " + baht(want) : "Expected " + baht(want);
    var saved = blob ? Ledger.proofPut(blob).catch(function () { return null; }) : Promise.resolve(null);
    var out = function (verdict, reason, extra) { return saved.then(function (id) { return Object.assign({ verdict: verdict, entry: null, reason: reason, rows: rows, imageId: id, ref: r.ref || null, bank: r.bank || null }, extra || {}); }); };
    row("Slip code intact", r.ok ? "pass" : "fail");
    if (!r.ok) return out("red", "The slip code is broken.");
    var used = Ledger.hasRef(r.ref) || Orders.all().filter(function (o) { return o.id !== (exp && exp.orderId) && o.kiosk && o.kiosk.ref === r.ref && o.status !== "cancelled"; })[0] || (busyRef[r.ref] ? { time: new Date().toISOString() } : null);
    row(used ? "Used before" : "Not used before", used ? "fail" : "pass");
    if (used) return out("red", "This slip was already used at " + hhmm(used.time || used.paidAt || Date.now()) + ".");
    if (navigator.onLine === false) { row("Bank: not reached", null); return out("amber", "No connection. The bank was not reached."); }
    var bank = within(confirmSlip({ bank: r.bank, ref: r.ref, amount: want, payload: text }), 6000).catch(function () { return { confirmed: false, reason: "unavailable" }; });
    var look = blob ? within(Vision.read("slip", blob), 9000).catch(function () { return null; }) : Promise.resolve(null);
    return Promise.all([bank, look]).then(function (a) {
      var b = a[0], rd = a[1] && a[1].slip ? a[1].slip : a[1], src = window.Bank && Bank.source() === "easyslip" ? "the bank" : "the bank";
      if (b.confirmed) row(src === "the bank" ? "Bank: EasySlip" : "Bank: confirmed", "pass");
      if (b.reason === "amount") { row("Bank shows " + baht(b.amount), "fail"); return out("red", "You paid " + baht(b.amount) + ". " + label + "."); }
      if (rd) {
        var printed = rd.amount != null ? Number(rd.amount) : null;
        if (rd.status === "scheduled" || rd.status === "pending") { row("Not a completed transfer", "fail"); return out("red", "This is not a completed transfer. The screen shows a " + rd.status + " transfer."); }
        if (printed != null && Math.abs(printed - want) > 0.004) { row("Slip " + baht(printed), "fail"); return out("red", "The slip says " + baht(printed) + ". " + label + "."); }
        var mine = localStorage.getItem(NAME) || "";
        if (rd.receiverName && mine && !sameName(rd.receiverName, mine)) { row("Paid to " + rd.receiverName, "fail"); return out("red", "Paid to " + rd.receiverName + ", not to this stall."); }
        if (rd.receiverName && mine) row("Paid to this stall", "pass");
        var when = rd.date && /^\d{1,2}:\d{2}$/.test(rd.time || "") ? new Date(rd.date + "T" + (rd.time.length < 5 ? "0" : "") + rd.time + ":00") : null;
        if (when && !isNaN(when) && Date.now() - when > 864e5) { row("Old slip", "fail"); return out("red", "This slip is too old, from " + when.toLocaleDateString("en-GB", { day: "numeric", month: "short" }) + "."); }
        if (rd.status === "completed") row("Transfer completed", "pass");
      }
      if (b.confirmed && rd) return out("green", "", { amount: b.amount != null ? b.amount : want, source: b.source, senderName: b.senderName || null });
      if (b.confirmed) { row("Slip details not read", null); return out("amber", "The bank confirmed it, but the slip could not be read."); }
      if (b.reason === "unknown" || b.reason === "not found") { row("Bank: not found", null); return out("amber", "The slip reads correctly. Not found at " + src + "."); }
      if (b.reason === "duplicate") { row("Used before", "fail"); return out("red", "This slip was already used."); }
      if (b.reason === "pending") { row("Not a completed transfer", "fail"); return out("red", "This is not a completed transfer."); }
      row("Bank: not reached", null); return out("amber", "The bank was not reached.");
    });
  }

  window.addEventListener("menu-change", function () { if (document.body.dataset.state === "order") drawMenu(); });
  window.addEventListener("storage", function (e) { if (e.key === "menu.v1" || e.key === "till.soldout") drawMenu(); });
  show("order"); drawMenu();
})();
