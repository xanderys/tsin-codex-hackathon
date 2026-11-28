// Till: point of sale. Tiles build an order, the pay screen takes it by PromptPay QR or cash. Orders sit in localStorage (decision 16).
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var OK = "orders", NUM = "vendor.promptpay", NAME = "vendor.name.v1", DEFAULT_NUM = "0952492302", JUST = "till.justPaid";
  if (localStorage.getItem("vendor.name.v1") === null) localStorage.setItem("vendor.name.v1", "Malee Demo");
  var baht = function (n) { n = Math.round(Number(n) * 100) / 100; return "฿" + n.toLocaleString("en-GB", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 }); };
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };
  var load = function (k, d) { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } };
  var save = function (k, v) { localStorage.setItem(k, JSON.stringify(v)); };
  var today = function () { return new Date().toDateString(); };
  var created = function (e) { return parseInt(String(e.id).slice(0, -6), 36) || Date.parse(e.time); };
  var sumOf = function (items) { return Math.round(items.reduce(function (s, i) { return s + i.price * i.qty; }, 0) * 100) / 100; };
  var G = function (n, z) { return window.Glyph ? Glyph.svg(n, z || 20) : ""; };
  var hhmm = function (t) { return new Date(t).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }); };

  // Orders: { id, n, time, items: [{ name, price, qty }], total, status: open|paid|done|cancelled, entryId,
  //   note?, method?: bank|unchecked|cash, paidAt?, tendered?, change? }
  var Orders = {
    all: function () { return load(OK, []); },
    set: function (l) { save(OK, l); },
    get: function (id) { return Orders.all().filter(function (o) { return o.id === id; })[0] || null; },
    open: function () { return Orders.all().filter(function (o) { return o.status === "open"; }); },
    nextN: function () { return Orders.all().filter(function (o) { return new Date(o.time).toDateString() === today(); }).reduce(function (m, o) { return Math.max(m, o.n || 0); }, 0) + 1; },
    add: function (items, note) {
      var l = Orders.all();
      var o = { id: "o" + Date.now().toString(36), n: Orders.nextN(), time: new Date().toISOString(), items: items, total: sumOf(items), status: "open" };
      if (note) o.note = note;
      l.push(o); Orders.set(l); return o;
    },
    remove: function (id) { Orders.set(Orders.all().filter(function (o) { return o.id !== id; })); },
    patch: function (id, p) { var l = Orders.all(); l.forEach(function (o) { if (o.id === id) Object.assign(o, p); }); Orders.set(l); },
    // A transfer of this amount closes the oldest open order; failing that, the oldest order marked Paid but not yet checked.
    // scan.js calls this before saving a scanned sale and stores the returned items on it. Returns the order or null.
    matchPaid: function (amount, entryId) {
      var l = Orders.all(), at = entryId ? created({ id: entryId }) : Date.now();
      var fits = function (o) { return Math.abs(o.total - amount) < 0.005 && Date.parse(o.time) <= at + 60000; };
      var o = l.filter(function (o) { return o.status === "open" && fits(o); })[0] ||
        l.filter(function (o) { return o.status === "paid" && fits(o) && o.entryId !== entryId; })[0];
      if (!o) return null;
      if (o.status === "paid" && o.entryId) Sales.put(o.entryId, { removed: true, replacedBy: entryId || "slip" });
      o.status = "done"; o.method = "bank"; o.paidAt = new Date().toISOString(); if (entryId) o.entryId = entryId;
      Orders.set(l);
      localStorage.setItem(JUST, o.id);
      if (entryId) Sales.put(entryId, saleMeta(o));
      draw();
      return o;
    }
  };
  window.Orders = Orders;

  function saleMeta(o) {
    var one = o.items.length === 1;
    return { itemName: one ? o.items[0].name : o.items.map(function (i) { return i.name + (i.qty > 1 ? " x" + i.qty : ""); }).join(", "), qty: one ? o.items[0].qty : 1, items: o.items, order: o.id, orderChecked: true };
  }
  function itemsLine(items) { return items.map(function (i) { return (i.qty > 1 ? i.qty + " " : "") + i.name; }).join(", "); }
  function age(t) { var m = Math.floor((Date.now() - Date.parse(t)) / 60000); return m < 1 ? "just now" : m < 60 ? m + " min" : Math.floor(m / 60) + " h " + (m % 60) + " min"; }
  function payee() { if (localStorage.getItem(NUM) === "0812345678") localStorage.setItem(NUM, DEFAULT_NUM); return { num: localStorage.getItem(NUM) || DEFAULT_NUM, name: localStorage.getItem(NAME) || "" }; }
  function stall() { return payee().name || "My stall"; }

  // The order being built: lines keyed by dish name, or a custom key for an unlisted amount.
  var cart = [], note = "", cat = "All";
  var cartItems = function () { return cart.map(function (l) { var i = { name: l.name, price: l.price, qty: l.qty }; if (l.custom) i.custom = true; return i; }); };
  var cartCount = function () { return cart.reduce(function (s, l) { return s + l.qty; }, 0); };
  function addLine(name, price, custom) {
    var l = !custom && cart.filter(function (x) { return x.key === name; })[0];
    if (l) l.qty++; else cart.push({ key: custom ? "c" + Date.now().toString(36) : name, name: name, price: Number(price), qty: 1, custom: !!custom });
  }
  function setQty(key, d) {
    cart.forEach(function (l) { if (l.key === key) l.qty += d; });
    cart = cart.filter(function (l) { return l.qty > 0; });
  }
  function clearCart() { cart = []; note = ""; $("tk-note").value = ""; }

  var toast = null, toastT = null;
  function say(t) {
    if (!toast) { toast = document.createElement("div"); toast.className = "toast"; toast.setAttribute("role", "status"); document.body.appendChild(toast); }
    toast.textContent = t; toast.classList.add("in");
    clearTimeout(toastT); toastT = setTimeout(function () { toast.classList.remove("in"); }, 2200);
  }

  // Two taps for anything destructive: the first arms the button for three seconds.
  function armed(btn, label) {
    if (btn.classList.contains("is-armed")) { btn.classList.remove("is-armed"); clearTimeout(btn._t); return true; }
    btn.classList.add("is-armed"); btn._was = btn._was || btn.getAttribute("aria-label") || btn.textContent;
    if (label) { if (btn.dataset.glyph && btn.textContent.trim()) btn.lastChild.textContent = label; else btn.setAttribute("aria-label", label); }
    btn._t = setTimeout(function () { btn.classList.remove("is-armed"); if (label && btn.textContent.trim()) btn.lastChild.textContent = btn._was; }, 3000);
    return false;
  }

  function draw() {
    var out = Menu.soldOut(), menu = Menu.get().filter(function (m) { return m.name && Number(m.price) > 0; });
    var cats = Menu.cats(); if (cat !== "All" && cats.indexOf(cat) < 0) cat = "All";
    var pi = $("pos-import"); if (pi) pi.hidden = true;
    $("pos-stall").textContent = stall();
    $("pos-no").textContent = "Order #" + Orders.nextN();
    $("pos-cats").hidden = cats.length < 2;
    $("pos-cats").innerHTML = ["All"].concat(cats).map(function (c) { return '<button class="pos-chip" type="button" role="tab" data-cat="' + esc(c) + '" aria-selected="' + (c === cat) + '">' + esc(c) + "</button>"; }).join("");
    var qty = {}; cart.forEach(function (l) { if (!l.custom) qty[l.key] = l.qty; });
    $("tiles").innerHTML = menu.filter(function (m) { return cat === "All" || Menu.cat(m) === cat; }).map(function (m) {
      var q = qty[m.name] || 0, off = out.indexOf(m.name) >= 0;
      return '<button class="tile' + (q ? " on" : "") + (off ? " out" : "") + '" type="button" data-dish="' + esc(m.name) + '"' + (off ? ' aria-disabled="true"' : "") + '>' +
        '<span class="tile-name">' + esc(m.name) + (m.nameEn ? "<small>" + esc(m.nameEn) + "</small>" : "") + '</span><span class="tile-price">' + (off ? "Sold out" : baht(Number(m.price))) + '</span>' +
        (q ? '<span class="tile-n">' + q + '</span><span class="step" data-minus="' + esc(m.name) + '" role="button" aria-label="Remove one ' + esc(m.name) + '" data-glyph="remove"></span>' : "") + "</button>";
    }).join("") + '<button class="tile tile-custom" type="button" data-custom="1">' + G("add", 24) + '<span class="tile-name">Custom amount</span></button>';
    var n = cartCount(), total = sumOf(cart);
    $("till-bar").hidden = document.body.dataset.page !== "till";
    $("till-total").textContent = baht(total);
    $("till-count").textContent = n ? "#" + Orders.nextN() + ", " + n + (n > 1 ? " items" : " item") + ", subtotal " + baht(total) : "Order #" + Orders.nextN() + ", empty";
    $("till-qr").disabled = $("till-cash").disabled = !n;
    var open = Orders.open().sort(function (a, b) { return Date.parse(a.time) - Date.parse(b.time); });
    $("open-orders").hidden = !open.length;
    $("open-orders").innerHTML = open.map(function (o) {
      return '<div class="card order-card" data-order="' + o.id + '" role="button" tabindex="0" aria-label="Open order ' + o.n + '"><span class="card-name">#' + o.n + ", " + age(o.time) + '</span><span class="card-amt">' + baht(o.total) + "</span>" +
        '<span class="oc-items">' + esc(itemsLine(o.items)) + (o.note ? ", " + esc(o.note) : "") + "</span>" +
        (o.source === "kiosk" ? '<span class="oc-items"><span class="tag ' + (o.kiosk && o.kiosk.state === "needs" ? "large" : "later") + '">Customer screen</span>' + (o.kiosk && o.kiosk.state === "needs" ? "Needs you" + (o.kiosk.reason ? ": " + esc(o.kiosk.reason) : "") : "Waiting for payment") + "</span>" : "") +
        '<button class="step" type="button" data-cancel="' + o.id + '" aria-label="Cancel order ' + o.n + '" data-glyph="close"></button></div>';
    }).join("");
    if (!$("pos-ticket").hidden) drawTicket();
  }

  // Tiles: tap adds one, the minus removes one, a long press marks the dish sold out for today.
  var press = null, longFired = false;
  $("tiles").addEventListener("pointerdown", function (e) {
    var t = e.target.closest("[data-dish]"); if (!t || e.target.closest("[data-minus]")) return;
    longFired = false;
    press = setTimeout(function () {
      longFired = true;
      var off = Menu.toggleOut(t.dataset.dish);
      if (off) cart = cart.filter(function (l) { return l.custom || l.key !== t.dataset.dish; });
      say(t.dataset.dish + (off ? " sold out" : " back on")); draw();
      if (navigator.vibrate) navigator.vibrate(15);
    }, 550);
  });
  ["pointerup", "pointercancel", "pointerleave"].forEach(function (ev) { $("tiles").addEventListener(ev, function () { clearTimeout(press); }); });
  $("tiles").addEventListener("contextmenu", function (e) { e.preventDefault(); });
  $("tiles").addEventListener("click", function (e) {
    if (longFired) { longFired = false; return; }
    if (e.target.closest("[data-custom]")) { openCustom(); return; }
    var m = e.target.closest("[data-minus]");
    if (m) { setQty(m.dataset.minus, -1); draw(); return; }
    var t = e.target.closest("[data-dish]"); if (!t) return;
    if (t.classList.contains("out")) { say("Sold out. Hold to bring it back."); return; }
    addLine(t.dataset.dish, Menu.price(t.dataset.dish)); draw();
  });
  $("pos-cats").addEventListener("click", function (e) { var c = e.target.closest("[data-cat]"); if (c) { cat = c.dataset.cat; draw(); } });

  // Sheets: ticket, custom amount, shift
  function openSheet(el) { if (toast) toast.classList.remove("in"); el.hidden = false; requestAnimationFrame(function () { el.classList.add("in"); }); }
  function closeSheet(el) { if (el.hidden) return; el.classList.remove("in"); setTimeout(function () { if (!el.classList.contains("in")) el.hidden = true; }, 250); }
  ["pos-ticket", "pos-custom", "pos-shift"].forEach(function (id) { $(id).addEventListener("click", function (e) { if (e.target === $(id)) closeSheet($(id)); }); });
  $("tk-close").addEventListener("click", function () { closeSheet($("pos-ticket")); });
  $("cu-close").addEventListener("click", function () { closeSheet($("pos-custom")); });
  $("sh-close").addEventListener("click", function () { closeSheet($("pos-shift")); });

  // Ticket
  function drawTicket() {
    var total = sumOf(cart);
    $("tk-title").textContent = "Order #" + Orders.nextN();
    $("tk-lines").innerHTML = cart.length ? cart.map(function (l) {
      return '<div class="tk-line"><div class="tk-name">' + esc(l.name) + "<small>" + baht(l.price) + " each</small></div><div class=\"tk-amt\">" + baht(l.price * l.qty) + "</div>" +
        '<div class="tk-ctl"><button class="tk-step" type="button" data-dec="' + esc(l.key) + '" aria-label="One fewer ' + esc(l.name) + '">' + G("remove", 22) + '</button><span class="tk-qty">' + l.qty + "</span>" +
        '<button class="tk-step" type="button" data-inc="' + esc(l.key) + '" aria-label="One more ' + esc(l.name) + '">' + G("add", 22) + "</button>" +
        '<button class="tk-del" type="button" data-del="' + esc(l.key) + '" aria-label="Remove ' + esc(l.name) + '">' + G("trash", 22) + "</button></div></div>";
    }).join("") : '<p class="tk-empty">No items</p>';
    $("tk-sub").textContent = baht(total); $("tk-total").textContent = baht(total);
    $("tk-clear").disabled = $("tk-cash").disabled = $("tk-qr").disabled = !cart.length && !note;
    $("tk-qr").disabled = $("tk-cash").disabled = !cart.length;
  }
  $("tk-lines").addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b) return;
    if (b.dataset.inc) setQty(b.dataset.inc, 1);
    else if (b.dataset.dec) setQty(b.dataset.dec, -1);
    else if (b.dataset.del) cart = cart.filter(function (l) { return l.key !== b.dataset.del; });
    draw();
  });
  $("tk-note").addEventListener("input", function () { note = this.value.trim(); });
  $("tk-clear").addEventListener("click", function () {
    if (!armed(this, "Clear order?")) return;
    clearCart(); draw(); closeSheet($("pos-ticket"));
  });
  $("pos-sum").addEventListener("click", function () { drawTicket(); openSheet($("pos-ticket")); });

  // Keypads: digits, one decimal point, two decimals, up to 99,999.99
  function keypad(box, onChange) {
    box.innerHTML = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "del"].map(function (k) {
      return '<button type="button" data-k="' + k + '"' + (k === "del" ? ' aria-label="Delete">' + G("back", 24) : ">" + k) + "</button>";
    }).join("");
    var v = "";
    box.addEventListener("click", function (e) {
      var b = e.target.closest("[data-k]"); if (!b) return;
      var k = b.dataset.k;
      if (k === "del") v = v.slice(0, -1);
      else if (k === ".") { if (v.indexOf(".") < 0) v = (v || "0") + "."; }
      else if (!(/\.\d\d$/.test(v)) && v.replace(".", "").length < 7) v = v === "0" ? k : v + k;
      onChange(v);
    });
    return { set: function (x) { v = x; onChange(v); } };
  }

  // Custom amount
  var cuVal = 0;
  var cuPad = keypad($("cu-keys"), function (v) { cuVal = parseFloat(v) || 0; $("cu-amt").textContent = baht(cuVal); $("cu-add").disabled = !(cuVal > 0); });
  function openCustom() { cuPad.set(""); $("cu-name").value = ""; openSheet($("pos-custom")); }
  $("cu-add").addEventListener("click", function () {
    if (!(cuVal > 0)) return;
    addLine($("cu-name").value.trim() || "Custom amount", cuVal, true);
    closeSheet($("pos-custom")); draw();
  });

  // Pay screen
  var pay = $("pos-pay"), current = null, doneT = null;
  function view(name) { pay.querySelectorAll(".pf-view").forEach(function (v) { v.hidden = v.dataset.view !== name; }); pay.scrollTop = 0; }
  function showPay(name) {
    clearTimeout(doneT); view(name);
    if (pay.hidden) { pay.hidden = false; requestAnimationFrame(function () { pay.classList.add("in"); }); }
    closeSheet($("pos-ticket")); if (toast) toast.classList.remove("in");
  }
  function hidePay() { clearTimeout(doneT); pay.classList.remove("in"); setTimeout(function () { if (!pay.classList.contains("in")) pay.hidden = true; }, 220); current = null; draw(); }
  function drawQr(payload) {
    var q = qrcode(0, "M"); q.addData(payload); q.make();
    var n = q.getModuleCount(), cell = Math.max(4, Math.floor(720 / (n + 8))), size = cell * (n + 8), c = $("pay-qr"), x = c.getContext("2d");
    c.width = c.height = size; c.dataset.payload = payload;
    x.fillStyle = "#fff"; x.fillRect(0, 0, size, size); x.fillStyle = "#000";
    for (var r = 0; r < n; r++) for (var k = 0; k < n; k++) if (q.isDark(r, k)) x.fillRect((k + 4) * cell, (r + 4) * cell, cell, cell);
  }
  function fromCart() { var items = cartItems(); if (!items.length) return null; var o = Orders.add(items, note); clearCart(); return o; }
  function openQr(o, fresh) {
    if (!o) return;
    current = { order: o, fresh: !!fresh };
    drawQr(PromptPay.build({ mobile: payee().num, amount: o.total }));
    $("pf-stall").textContent = stall();
    $("pf-total").textContent = baht(o.total);
    $("pf-meta").textContent = "#" + o.n + "  " + itemsLine(o.items) + (o.note ? ". " + o.note : "");
    showPay("qr");
  }
  var given = 0;
  var cashPad = keypad($("pc-keys"), function (v) { given = parseFloat(v) || 0; drawCash(); });
  function drawCash() {
    var o = current && current.order; if (!o) return;
    $("pc-given").textContent = baht(given);
    var ch = Math.round((given - o.total) * 100) / 100;
    $("pc-change").textContent = !given ? "" : ch < 0 ? baht(-ch) + " short" : "Change " + baht(ch);
    $("pc-change").className = "pf-change" + (ch < 0 && given ? " bad" : "");
    $("pc-take").disabled = !(given >= o.total - 0.004);
  }
  function openCash(o, fresh) {
    if (!o) return;
    current = { order: o, fresh: !!fresh };
    $("pc-no").textContent = "Order #" + o.n + ", cash";
    $("pc-total").textContent = baht(o.total);
    $("pc-tenders").innerHTML = [o.total, 100, 500, 1000].filter(function (v, i) { return i === 0 || v > o.total; }).map(function (v, i) {
      return '<button class="pill-act" type="button" data-tender="' + v + '">' + (i ? baht(v) : "Exact") + "</button>";
    }).join("");
    cashPad.set(""); showPay("cash");
  }
  $("till-qr").addEventListener("click", function () { openQr(fromCart(), true); });
  $("tk-qr").addEventListener("click", function () { openQr(fromCart(), true); });
  $("till-cash").addEventListener("click", function () { openCash(fromCart(), true); });
  $("tk-cash").addEventListener("click", function () { openCash(fromCart(), true); });
  $("pf-cash").addEventListener("click", function () { if (current) openCash(current.order, current.fresh); });
  $("pc-back").addEventListener("click", function () { if (current) openQr(Orders.get(current.order.id) || current.order, current.fresh); });
  $("pc-tenders").addEventListener("click", function (e) { var b = e.target.closest("[data-tender]"); if (b) cashPad.set(String(Number(b.dataset.tender))); });

  // Back to order: a new order goes back to the ticket for editing; one reopened from the queue stays open.
  $("pf-back").addEventListener("click", function () {
    var c = current; if (!c) return;
    if (c.fresh) {
      var o = Orders.get(c.order.id) || c.order;
      if (o.status === "open") {
        Orders.remove(o.id);
        cart = o.items.map(function (i) { return { key: i.custom ? "c" + Math.random().toString(36).slice(2) : i.name, name: i.name, price: i.price, qty: i.qty, custom: !!i.custom }; });
        note = o.note || ""; $("tk-note").value = note;
      }
    }
    hidePay();
  });

  // Paid without check: the vendor saw the transfer arrive. Saved as not confirmed until a slip or the bank checks it.
  $("pf-paid").addEventListener("click", function () {
    var o = current && current.order; if (!o) return;
    Orders.patch(o.id, { status: "paid", method: "unchecked", paidAt: new Date().toISOString() });
    Ledger.add({ type: "income", amount: o.total, status: "unconfirmed" }).then(function (entry) {
      Orders.patch(o.id, { entryId: entry.id });
      Sales.put(entry.id, Object.assign(saleMeta(o), { till: true }));
      refreshLedger();
    });
    done(Orders.get(o.id));
  });
  $("pc-take").addEventListener("click", function () {
    var o = current && current.order; if (!o || given < o.total - 0.004) return;
    var change = Math.round((given - o.total) * 100) / 100;
    Orders.patch(o.id, { status: "done", method: "cash", paidAt: new Date().toISOString(), tendered: given, change: change });
    Ledger.add({ type: "income", amount: o.total, status: "unconfirmed" }).then(function (entry) {
      Orders.patch(o.id, { entryId: entry.id });
      Sales.put(entry.id, Object.assign(saleMeta(o), { cash: true, tendered: given, change: change, reviewed: true, till: true }));
      refreshLedger();
    });
    done(Orders.get(o.id));
  });
  $("pf-check").addEventListener("click", function () {
    var o = current && current.order; if (!o) return;
    sessionStorage.setItem("verify.order", o.id);
    var ex = $("expect"); if (ex) { ex.value = o.total; ex.dispatchEvent(new Event("input", { bubbles: true })); }
    pay.classList.remove("in"); pay.hidden = true; current = null;
    location.hash = "#verify";
  });

  // The ledger entry a slip created for this order, if any.
  function slipEntry(o) {
    var side = Sales.all(), key = JSON.stringify(o.items.map(function (i) { return [i.name, i.price, i.qty]; }));
    var hits = Ledger.all().filter(function (e) {
      var m = side[e.id] || {};
      return e.type === "income" && !m.removed && !m.cash && e.ref && Math.abs(e.amount - o.total) < 0.005 && m.items &&
        JSON.stringify(m.items.map(function (i) { return [i.name, i.price, i.qty]; })) === key;
    });
    return hits.sort(function (a, b) { return Date.parse(b.time) - Date.parse(a.time); })[0] || null;
  }
  function methodOf(o) {
    if (o.method === "cash") return "Cash";
    if (o.method === "unchecked" || o.status === "paid") return "PromptPay, not checked";
    var e = slipEntry(o);
    return e && e.status === "confirmed" ? "PromptPay, bank checked" : "PromptPay, slip read";
  }

  function done(o) {
    if (!o) return;
    current = { order: o, fresh: false };
    $("pd-title").textContent = o.method === "unchecked" ? "Saved" : "Paid";
    $("pd-amt").textContent = baht(o.total);
    $("pd-sub").textContent = "Order #" + o.n + ", " + methodOf(o);
    $("pd-change").textContent = o.method === "cash" && o.change > 0 ? "Change " + baht(o.change) : "";
    showPay("done"); draw();
    if (!(o.change > 0)) doneT = setTimeout(hidePay, 3200);
  }
  $("pd-next").addEventListener("click", hidePay);
  $("pd-receipt").addEventListener("click", function () { if (current) receipt(current.order); });
  $("pr-done").addEventListener("click", hidePay);

  function receipt(o) {
    o = Orders.get(o.id) || o; current = { order: o, fresh: false };
    var e = o.method === "cash" || o.method === "unchecked" ? null : slipEntry(o), when = new Date(o.paidAt || o.time);
    var row = function (a, b, cls) { return '<div class="r-row' + (cls ? " " + cls : "") + '"><span>' + esc(a) + "</span><span>" + esc(b) + "</span></div>"; };
    $("pr-paper").innerHTML = "<h2>" + esc(stall()) + "</h2>" +
      '<p class="r-sub">Order #' + o.n + ", " + when.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) + " " + hhmm(when) + "</p>" +
      o.items.map(function (i) { return row((i.qty > 1 ? i.qty + " x " : "") + i.name, baht(i.price * i.qty)); }).join("") +
      (o.note ? '<p class="r-note">' + esc(o.note) + "</p>" : "") + "<hr>" +
      row("Total", baht(o.total), "r-total") + row("Paid by", methodOf(o)) +
      (o.method === "cash" ? row("Cash given", baht(o.tendered)) + row("Change", baht(o.change || 0)) : "") +
      (e && e.ref ? row("Slip ref", e.ref) : "") +
      (e && e.bank && window.Slip && Slip.BANKS[e.bank] ? row("From", Slip.BANKS[e.bank]) : "");
    clearTimeout(doneT); showPay("receipt");
  }

  // Open orders
  $("open-orders").addEventListener("click", function (e) {
    var c = e.target.closest("[data-cancel]");
    if (c) { e.stopPropagation(); if (!armed(c, "Tap again to cancel order")) return; Orders.patch(c.dataset.cancel, { status: "cancelled" }); say("Order cancelled"); draw(); return; }
    var o = e.target.closest("[data-order]"); if (o) openQr(Orders.get(o.dataset.order), false);
  });

  // Shift summary for today
  function shift() {
    var d0 = today(), side = Sales.all(), meta = function (e) { return side[e.id] || {}; };
    var live = Ledger.all().filter(function (e) { return e.type === "income" && e.status !== "rejected" && !meta(e).removed && new Date(e.time).toDateString() === d0; });
    var sum = function (a) { return a.reduce(function (s, e) { return s + e.amount; }, 0); };
    var cash = sum(live.filter(function (e) { return meta(e).cash; }));
    var checked = sum(live.filter(function (e) { return e.status === "confirmed" && !meta(e).cash; }));
    var unc = sum(live.filter(function (e) { return e.status !== "confirmed" && !meta(e).cash; }));
    var paid = Orders.all().filter(function (o) { return (o.status === "done" || o.status === "paid") && new Date(o.paidAt || o.time).toDateString() === d0; });
    var best = {}; paid.forEach(function (o) { o.items.forEach(function (i) { var b = best[i.name] = best[i.name] || { q: 0, t: 0 }; b.q += i.qty; b.t += i.price * i.qty; }); });
    var top = Object.keys(best).sort(function (a, b) { return best[b].q - best[a].q || best[b].t - best[a].t; }).slice(0, 5);
    var rows = function (l) { return '<dl class="sh-rows">' + l.map(function (r) { return "<div><dt>" + esc(r[0]) + "</dt><dd>" + esc(r[1]) + "</dd></div>"; }).join("") + "</dl>"; };
    var paidSum = sum(paid.map(function (o) { return { amount: o.total }; }));
    $("sh-body").innerHTML = '<p class="hero-label">Takings</p><p class="sh-big">' + baht(checked + unc + cash) + "</p>" +
      rows([["Bank-checked transfers", baht(checked)], ["Transfers not checked", baht(unc)], ["Cash", baht(cash)],
        ["Orders paid", String(paid.length)], ["Average order", paid.length ? baht(paidSum / paid.length) : baht(0)], ["Open orders", String(Orders.open().length)]]) +
      (top.length ? '<p class="sh-h">Best sellers</p>' + rows(top.map(function (k) { return [k, best[k].q + " sold, " + baht(best[k].t)]; })) : "") +
      (paid.length ? '<p class="sh-h">Receipts</p>' + paid.slice().reverse().slice(0, 20).map(function (o) {
        return '<button class="sh-order" type="button" data-receipt="' + o.id + '"><span>#' + o.n + " " + hhmm(o.paidAt || o.time) + ", " + esc(itemsLine(o.items)) + "</span><span>" + baht(o.total) + "</span></button>";
      }).join("") : "");
  }
  $("pos-shift-btn").addEventListener("click", function () { shift(); openSheet($("pos-shift")); });
  $("sh-body").addEventListener("click", function (e) {
    var b = e.target.closest("[data-receipt]"); if (!b) return;
    closeSheet($("pos-shift")); receipt(Orders.get(b.dataset.receipt));
  });

  document.addEventListener("keydown", function (e) {
    if (e.key !== "Escape") return;
    if (!pay.hidden) { if (current && current.fresh && !$("pos-pay").querySelector('[data-view="qr"]').hidden) $("pf-back").click(); else hidePay(); return; }
    ["pos-ticket", "pos-custom", "pos-shift"].forEach(function (id) { closeSheet($(id)); });
  });

  // A slip checked in Verify for an order shows the paid screen on return to the Till.
  function onTill() {
    if (document.body.dataset.page !== "till") return;
    var id = localStorage.getItem(JUST); if (!id) return;
    localStorage.removeItem(JUST);
    var o = Orders.get(id); if (o && o.status === "done") setTimeout(function () { done(Orders.get(id)); }, 400);
  }

  // PromptPay number and name, in More. The name is the one Verify matches against the slip receiver.
  $("pp-num").value = payee().num; $("pp-name").value = payee().name;
  $("pp-num").addEventListener("change", function () {
    var v = this.value.replace(/\D/g, "");
    if (/^0\d{9}$/.test(v)) localStorage.setItem(NUM, v); else this.value = payee().num;
  });
  $("pp-name").addEventListener("change", function () {
    localStorage.setItem(NAME, this.value.trim()); var m = $("me-name"); if (m) m.value = this.value.trim();
  });

  // Ledger: scan.js draws the list; this pass redraws rows and totals so cash shows apart from bank-checked income.
  var STATUS = { confirmed: ["Bank confirmed", "tag later pos"], unconfirmed: ["Not confirmed", "tag large"], rejected: ["Rejected", "tag over"], manual: ["Manual", "tag later"] };
  var hhmm = function (t) { return new Date(t).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }); };
  function merchantOf(id) { try { return (JSON.parse(localStorage.getItem("ledger.merchants")) || {})[id] || ""; } catch (x) { return ""; } }
  // The main list holds real transactions only: bank-confirmed transfers, cash and costs. The rest sits behind one row at the bottom.
  var aside = false;
  function realTx(e, sm) { return !sm.removed && (e.type === "cost" || e.status === "confirmed" || !!sm.cash); }
  function renderLedger() {
    var list = Ledger.all(), side = Sales.all(), d0 = today();
    var meta = function (e) { return side[e.id] || {}; };
    var real = list.filter(function (e) { return realTx(e, meta(e)); }), rest = list.filter(function (e) { return !realTx(e, meta(e)); });
    var live = real.filter(function (e) { return new Date(e.time).toDateString() === d0; });
    var sum = function (a) { return a.reduce(function (s, e) { return s + e.amount; }, 0); };
    var inc = live.filter(function (e) { return e.type === "income"; });
    var checked = sum(inc.filter(function (e) { return e.status === "confirmed" && !meta(e).cash; }));
    var cash = sum(inc.filter(function (e) { return meta(e).cash; }));
    var out = sum(live.filter(function (e) { return e.type === "cost"; }));
    $("l-net").textContent = baht(checked + cash - out); $("l-net").className = "headline" + (checked + cash - out < 0 ? " bad" : "");
    $("l-in").textContent = baht(checked) + " checked" + (cash ? ", " + baht(cash) + " cash" : "");
    $("l-unc").hidden = true;
    $("l-out").textContent = baht(out) + " costs";
    if (!rest.length) aside = false;
    var shown = aside ? rest : real;
    if (!list.length) { $("l-list").innerHTML = '<p class="empty">No sales yet</p>'; return; }
    var days = {}, order = [];
    shown.slice().sort(function (a, b) { return Date.parse(b.time) - Date.parse(a.time); }).forEach(function (e) {
      var d = new Date(e.time).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
      if (!days[d]) { days[d] = []; order.push(d); }
      days[d].push(e);
    });
    var link = function (label, glyph) { return '<div class="group glass"><div class="item" data-aside="1" role="button" tabindex="0"><div class="row"><span class="mark" data-glyph="' + glyph + '"></span><div class="m">' + label + '</div><div class="a" data-glyph="chevron" data-glyph-size="16"></div></div></div></div>'; };
    $("l-list").innerHTML = (aside ? link("Back to transactions", "back") : "") + order.map(function (d) {
      return '<div class="day"><span>' + d + '</span></div><div class="group glass">' + days[d].map(function (e) {
        var sm = meta(e), cost = e.type === "cost", s = sm.cash ? ["Cash", "tag later"] : STATUS[e.status] || STATUS.manual;
        if (sm.removed) s = [sm.replacedBy ? "Replaced by slip" : "Removed", "tag later"];
        var what = sm.items && sm.items.length ? sm.items.map(function (i) { return i.name + (i.qty > 1 ? " x" + i.qty : ""); }).join(", ") : sm.itemName ? sm.itemName + (sm.qty > 1 ? " x" + sm.qty : "") : (e.bank && window.Slip && Slip.BANKS[e.bank]) || (cost ? merchantOf(e.id) || "Cost" : "Income");
        return '<div class="item" data-entry="' + e.id + '" role="button" tabindex="0"><div class="row"><span class="mark" data-glyph="' + (cost ? "cost" : sm.cash ? "cash" : "qr") + '"></span><div class="m">' + esc(what) + '<small><span class="' + s[1] + '">' + s[0] + "</span>" + hhmm(e.time) +
          '</small></div><div class="a">' + (cost ? "-" : "") + baht(e.amount) + "</div></div></div>";
      }).join("") + "</div>";
    }).join("") + (!aside && rest.length ? link("Rejected and unconfirmed (" + rest.length + ")", "warning") : "") + (!shown.length ? '<p class="empty">No sales yet</p>' : "");
  }
  $("l-list").addEventListener("click", function (e) { if (e.target.closest("[data-aside]")) { aside = !aside; refreshLedger(); window.scrollTo(0, 0); } });

  // Close day (drawn by scan.js): split cash out of "Income not confirmed".
  function patchClose() {
    var box = $("close-day"); if (box.hidden || box.querySelector("[data-cash]")) return;
    var hs = box.querySelectorAll(".panel-head h2");
    if (hs[0]) hs[0].setAttribute("data-glyph", "calendar");
    if (hs[1]) hs[1].setAttribute("data-glyph", "warning");
    box.querySelectorAll("[data-keep]").forEach(function (b) { b.setAttribute("data-glyph", "check"); b.setAttribute("data-glyph-size", "18"); });
    box.querySelectorAll("[data-drop]").forEach(function (b) { b.setAttribute("data-glyph", "trash"); b.setAttribute("data-glyph-size", "18"); });
    var side = Sales.all(), d0 = today();
    var cash = Ledger.all().filter(function (e) { return e.type === "income" && side[e.id] && side[e.id].cash && !side[e.id].removed && new Date(e.time).toDateString() === d0; }).reduce(function (s, e) { return s + e.amount; }, 0);
    box.querySelectorAll(".detail-rows > div").forEach(function (r) {
      var dt = r.querySelector("dt"), dd = r.querySelector("dd"); if (!dt || !dd) return;
      var v = (/-/.test(dd.textContent) ? -1 : 1) * (parseFloat(dd.textContent.replace(/[^\d.]/g, "")) || 0);
      if (dt.textContent === "Net") dd.textContent = baht(v + cash);
      if (dt.textContent === "Income not confirmed") {
        dd.textContent = baht(Math.max(0, v - cash));
        var c = document.createElement("div"); c.dataset.cash = "1"; c.innerHTML = "<dt>Cash, self-reported</dt><dd>" + baht(cash) + "</dd>"; r.parentNode.insertBefore(c, r);
      }
    });
  }

  // Observers see our own writes too (callbacks are async), so drop those records after each pass.
  var listObs = new MutationObserver(function () { refreshLedger(); }), closeObs = new MutationObserver(function () { patchClose(); closeObs.takeRecords(); });
  function refreshLedger() { renderLedger(); patchClose(); listObs.takeRecords(); closeObs.takeRecords(); }
  listObs.observe($("l-list"), { childList: true });
  closeObs.observe($("close-day"), { childList: true });


  // A renamed dish keeps its place in the order being built and in unpaid orders.
  window.addEventListener("menu-rename", function (e) {
    var a = e.detail.from, b = e.detail.to;
    cart.forEach(function (l) { if (!l.custom && l.key === a) { l.key = b; l.name = b; } });
    var l = Orders.all();
    l.forEach(function (o) { if (o.status === "open") o.items.forEach(function (i) { if (i.name === a) i.name = b; }); });
    Orders.set(l); draw();
  });
  window.addEventListener("menu-change", function () { draw(); });
  // Customer screen in another tab or window: redraw, and a newly paid kiosk order raises the toast.
  var kioskSeen = {}; Orders.all().forEach(function (o) { if (o.status === "done") kioskSeen[o.id] = 1; });
  window.addEventListener("storage", function (e) {
    if (e.key !== OK) return;
    Orders.all().forEach(function (o) { if (o.status === "done" && !kioskSeen[o.id]) { kioskSeen[o.id] = 1; if (o.source === "kiosk") say("Order #" + o.n + " paid on the customer screen"); } });
    draw(); refreshLedger();
  });
  window.addEventListener("hashchange", function () { draw(); onTill(); });
  setInterval(function () { if (document.body.dataset.page === "till" && Orders.open().length) draw(); }, 30000);
  draw(); refreshLedger(); onTill();
})();
