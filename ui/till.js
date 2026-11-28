// Till: dish tiles build an order; QR or cash takes it. Orders sit in localStorage until paid (decision 16).
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var OK = "orders", OUT = "till.soldout", NUM = "vendor.promptpay", NAME = "vendor.name.v1", DEFAULT_NUM = "0812345678";
  if (localStorage.getItem("vendor.name.v1") === null) localStorage.setItem("vendor.name.v1", "Malee Demo");
  var baht = function (n) { return "฿" + Number(n).toLocaleString("en-GB", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 }); };
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };
  var load = function (k, d) { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } };
  var save = function (k, v) { localStorage.setItem(k, JSON.stringify(v)); };
  var today = function () { return new Date().toDateString(); };
  var created = function (e) { return parseInt(String(e.id).slice(0, -6), 36) || Date.parse(e.time); };

  // Orders: { id, n, time, items: [{ name, price, qty }], total, status: open|paid|done|cancelled, entryId }
  var Orders = {
    all: function () { return load(OK, []); },
    set: function (l) { save(OK, l); },
    open: function () { return Orders.all().filter(function (o) { return o.status === "open"; }); },
    add: function (items) {
      var l = Orders.all(), n = l.filter(function (o) { return new Date(o.time).toDateString() === today(); }).length + 1;
      var o = { id: "o" + Date.now().toString(36), n: n, time: new Date().toISOString(), items: items, total: items.reduce(function (s, i) { return s + i.price * i.qty; }, 0), status: "open" };
      l.push(o); Orders.set(l); return o;
    },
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
      o.status = "done"; if (entryId) o.entryId = entryId;
      Orders.set(l);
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

  // Sold out is for today only.
  function soldOut() { var s = load(OUT, {}); return s.day === today() ? s.names || [] : []; }
  function toggleOut(name) {
    var l = soldOut(), i = l.indexOf(name);
    if (i < 0) { l.push(name); delete cart[name]; } else l.splice(i, 1);
    save(OUT, { day: today(), names: l });
  }

  var cart = {};
  function cartItems() {
    return Menu.get().filter(function (m) { return cart[m.name]; }).map(function (m) { return { name: m.name, price: Number(m.price), qty: cart[m.name] }; });
  }

  var toast = null, toastT = null;
  function say(t) {
    if (!toast) { toast = document.createElement("div"); toast.className = "toast"; toast.setAttribute("role", "status"); document.body.appendChild(toast); }
    toast.textContent = t; toast.classList.add("in");
    clearTimeout(toastT); toastT = setTimeout(function () { toast.classList.remove("in"); }, 2200);
  }

  function age(t) { var m = Math.floor((Date.now() - Date.parse(t)) / 60000); return m < 1 ? "now" : m < 60 ? m + " min" : Math.floor(m / 60) + " h"; }

  function draw() {
    var out = soldOut();
    $("tiles").innerHTML = Menu.get().filter(function (m) { return m.name && Number(m.price) > 0; }).map(function (m) {
      var q = cart[m.name] || 0, off = out.indexOf(m.name) >= 0;
      return '<button class="tile' + (q ? " on" : "") + (off ? " out" : "") + '" type="button" data-dish="' + esc(m.name) + '"' + (off ? ' aria-disabled="true"' : "") + '>' +
        '<span class="tile-name">' + esc(m.name) + '</span><span class="tile-price">' + (off ? "Sold out" : baht(Number(m.price))) + '</span>' +
        (q ? '<span class="tile-n">' + q + '</span><span class="step" data-minus="' + esc(m.name) + '" role="button" aria-label="Remove one ' + esc(m.name) + '" data-glyph="remove"></span>' : "") + "</button>";
    }).join("");
    var items = cartItems(), n = items.reduce(function (s, i) { return s + i.qty; }, 0), total = items.reduce(function (s, i) { return s + i.price * i.qty; }, 0);
    $("till-hint").hidden = !!n || !!Orders.open().length;
    $("till-bar").hidden = !n || document.body.dataset.page !== "till";
    $("till-total").textContent = baht(total);
    $("till-count").textContent = n + (n > 1 ? " items" : " item");
    var open = Orders.open();
    $("open-orders").hidden = !open.length;
    $("open-orders").innerHTML = open.map(function (o) {
      return '<div class="card order-card" data-order="' + o.id + '" role="button" tabindex="0"><span class="card-name">#' + o.n + " " + age(o.time) + '</span><span class="card-amt">' + baht(o.total) + "</span>" +
        '<button class="step" type="button" data-cancel="' + o.id + '" aria-label="Cancel order ' + o.n + '" data-glyph="close"></button></div>';
    }).join("");
  }

  // Tap adds one, the minus removes one, a long press marks the dish sold out for today.
  var press = null, longFired = false;
  $("tiles").addEventListener("pointerdown", function (e) {
    var t = e.target.closest("[data-dish]"); if (!t || e.target.closest("[data-minus]")) return;
    longFired = false;
    press = setTimeout(function () { longFired = true; toggleOut(t.dataset.dish); draw(); if (navigator.vibrate) navigator.vibrate(15); }, 550);
  });
  ["pointerup", "pointercancel", "pointerleave"].forEach(function (ev) { $("tiles").addEventListener(ev, function () { clearTimeout(press); }); });
  $("tiles").addEventListener("contextmenu", function (e) { e.preventDefault(); });
  $("tiles").addEventListener("click", function (e) {
    if (longFired) { longFired = false; return; }
    var m = e.target.closest("[data-minus]");
    if (m) { var k = m.dataset.minus; cart[k] = Math.max(0, (cart[k] || 0) - 1); if (!cart[k]) delete cart[k]; draw(); return; }
    var t = e.target.closest("[data-dish]"); if (!t || t.classList.contains("out")) return;
    cart[t.dataset.dish] = (cart[t.dataset.dish] || 0) + 1; draw();
  });
  $("till-clear").addEventListener("click", function () { cart = {}; draw(); });

  $("open-orders").addEventListener("click", function (e) {
    var c = e.target.closest("[data-cancel]");
    if (c) { Orders.patch(c.dataset.cancel, { status: "cancelled" }); draw(); return; }
    var o = e.target.closest("[data-order]"); if (o) openQr(o.dataset.order);
  });

  // Payment sheet
  var sheet = $("pay"), current = null;
  function payee() { return { num: localStorage.getItem(NUM) || DEFAULT_NUM, name: localStorage.getItem(NAME) || "" }; }
  function drawQr(payload) {
    var q = qrcode(0, "M"); q.addData(payload); q.make();
    var n = q.getModuleCount(), cell = Math.max(4, Math.floor(640 / (n + 8))), size = cell * (n + 8), c = $("pay-qr"), x = c.getContext("2d");
    c.width = c.height = size; c.dataset.payload = payload;
    x.fillStyle = "#fff"; x.fillRect(0, 0, size, size); x.fillStyle = "#000";
    for (var r = 0; r < n; r++) for (var k = 0; k < n; k++) if (q.isDark(r, k)) x.fillRect((k + 4) * cell, (r + 4) * cell, cell, cell);
  }
  function itemsLine(items) { return items.map(function (i) { return (i.qty > 1 ? i.qty + " " : "") + i.name; }).join(", "); }
  function mode(m) { $("pay-qr-box").hidden = $("pay-qr-acts").hidden = m !== "qr"; $("pay-cash").hidden = m !== "cash"; $("pay-change").hidden = m !== "change"; }
  function openSheet() { if (toast) toast.classList.remove("in"); sheet.hidden = false; requestAnimationFrame(function () { sheet.classList.add("in"); }); }
  function closeSheet() { sheet.classList.remove("in"); setTimeout(function () { sheet.hidden = true; }, 250); current = null; }

  function openQr(id) {
    var o = Orders.all().filter(function (x) { return x.id === id; })[0]; if (!o) return;
    current = { order: o };
    var p = payee();
    drawQr(PromptPay.build({ mobile: p.num, amount: o.total }));
    $("pay-payee").textContent = (p.name ? p.name + ", " : "") + p.num;
    $("pay-no").setAttribute("data-glyph", "qr"); $("pay-no").textContent = "#" + o.n;
    $("pay-amt").textContent = baht(o.total); $("pay-items").textContent = itemsLine(o.items);
    mode("qr"); openSheet();
  }

  function openCash() {
    var items = cartItems(); if (!items.length) return;
    var total = items.reduce(function (s, i) { return s + i.price * i.qty; }, 0);
    current = { items: items, total: total };
    $("pay-no").setAttribute("data-glyph", "cash"); $("pay-no").textContent = "Cash";
    $("pay-amt").textContent = baht(total); $("pay-items").textContent = itemsLine(items);
    $("pay-tender").innerHTML = [total, 100, 500, 1000].filter(function (v, i) { return i === 0 || v > total; }).map(function (v, i) {
      return '<button class="pill-act" type="button" data-glyph="cash" data-tender="' + v + '">' + (i ? baht(v) : "Exact") + "</button>";
    }).join("");
    mode("cash"); openSheet();
  }

  $("till-qr").addEventListener("click", function () {
    var items = cartItems(); if (!items.length) return;
    var o = Orders.add(items); cart = {}; draw(); openQr(o.id);
  });
  $("till-cash").addEventListener("click", openCash);

  // Paid: the vendor saw the transfer arrive. Saved as not confirmed until a slip or the bank checks it.
  $("pay-paid").addEventListener("click", function () {
    var o = current && current.order; if (!o) return;
    Orders.patch(o.id, { status: "paid" });
    Ledger.add({ type: "income", amount: o.total, status: "unconfirmed" }).then(function (entry) {
      Orders.patch(o.id, { entryId: entry.id });
      Sales.put(entry.id, Object.assign(saleMeta(o), { till: true }));
      refreshLedger();
    });
    say(baht(o.total) + " saved, not confirmed");
    closeSheet(); draw();
  });
  $("pay-check").addEventListener("click", function () {
    var o = current && current.order; if (!o) return;
    var ex = $("expect"); if (ex) { ex.value = o.total; ex.dispatchEvent(new Event("input", { bubbles: true })); }
    closeSheet(); location.hash = "#verify";
  });
  $("pay-tender").addEventListener("click", function (e) {
    var b = e.target.closest("[data-tender]"); if (!b || !current || current.order) return;
    var c = current, given = Number(b.dataset.tender), change = given - c.total;
    Ledger.add({ type: "income", amount: c.total, status: "unconfirmed" }).then(function (entry) {
      var o = { id: null, items: c.items };
      Sales.put(entry.id, Object.assign(saleMeta(o), { order: null, cash: true, tendered: given, change: change, reviewed: true, till: true }));
      refreshLedger();
    });
    cart = {}; draw();
    if (change > 0) { $("pay-change-amt").textContent = baht(change); mode("change"); } else { say(baht(c.total) + " cash saved"); closeSheet(); }
  });
  $("pay-next").addEventListener("click", closeSheet);
  $("pay-close").addEventListener("click", closeSheet);
  sheet.addEventListener("click", function (e) { if (e.target === sheet) closeSheet(); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !sheet.hidden) closeSheet(); });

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
  var STATUS = { confirmed: ["Confirmed by demo bank", "tag later pos"], unconfirmed: ["Not confirmed", "tag large"], rejected: ["Rejected", "tag over"], manual: ["Manual", "tag later"] };
  var hhmm = function (t) { return new Date(t).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }); };
  function merchantOf(id) { try { return (JSON.parse(localStorage.getItem("ledger.merchants")) || {})[id] || ""; } catch (x) { return ""; } }
  function renderLedger() {
    var list = Ledger.all(), side = Sales.all(), d0 = today();
    var meta = function (e) { return side[e.id] || {}; };
    var live = list.filter(function (e) { return e.status !== "rejected" && !meta(e).removed && new Date(e.time).toDateString() === d0; });
    var sum = function (a) { return a.reduce(function (s, e) { return s + e.amount; }, 0); };
    var inc = live.filter(function (e) { return e.type === "income"; });
    var checked = sum(inc.filter(function (e) { return e.status === "confirmed"; }));
    var cash = sum(inc.filter(function (e) { return meta(e).cash; }));
    var unc = sum(inc.filter(function (e) { return e.status === "unconfirmed" && !meta(e).cash; }));
    var out = sum(live.filter(function (e) { return e.type === "cost"; }));
    $("l-net").textContent = baht(checked + cash - out); $("l-net").className = "headline" + (checked + cash - out < 0 ? " bad" : "");
    $("l-in").textContent = baht(checked) + " checked" + (cash ? ", " + baht(cash) + " cash" : "");
    $("l-unc").hidden = !unc; $("l-unc").textContent = baht(unc) + " not confirmed";
    $("l-out").textContent = baht(out) + " costs";
    if (!list.length) { $("l-list").innerHTML = '<p class="empty">No sales yet</p>'; return; }
    var days = {}, order = [];
    list.slice().sort(function (a, b) { return Date.parse(b.time) - Date.parse(a.time); }).forEach(function (e) {
      var d = new Date(e.time).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
      if (!days[d]) { days[d] = []; order.push(d); }
      days[d].push(e);
    });
    $("l-list").innerHTML = order.map(function (d) {
      return '<div class="day"><span>' + d + '</span></div><div class="group glass">' + days[d].map(function (e) {
        var sm = meta(e), cost = e.type === "cost", s = sm.cash ? ["Cash", "tag later"] : STATUS[e.status] || STATUS.manual;
        if (e.status === "confirmed" && sm.source === "easyslip" && !sm.cash) s = ["Bank confirmed", s[1]];
        if (sm.removed) s = [sm.replacedBy ? "Replaced by slip" : "Removed", "tag later"];
        var what = sm.items && sm.items.length ? sm.items.map(function (i) { return i.name + (i.qty > 1 ? " x" + i.qty : ""); }).join(", ") : sm.itemName ? sm.itemName + (sm.qty > 1 ? " x" + sm.qty : "") : (e.bank && window.Slip && Slip.BANKS[e.bank]) || (cost ? merchantOf(e.id) || "Cost" : "Income");
        return '<div class="item"><div class="row"><span class="mark" data-glyph="' + (cost ? "cost" : sm.cash ? "cash" : "qr") + '"></span><div class="m">' + esc(what) + '<small><span class="' + s[1] + '">' + s[0] + "</span>" + hhmm(e.time) +
          '</small></div><div class="a">' + (cost ? "-" : "") + baht(e.amount) + "</div></div></div>";
      }).join("") + "</div>";
    }).join("");
  }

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
    if (cart[a]) { cart[b] = (cart[b] || 0) + cart[a]; delete cart[a]; }
    var l = Orders.all();
    l.forEach(function (o) { if (o.status === "open") o.items.forEach(function (i) { if (i.name === a) i.name = b; }); });
    Orders.set(l); draw();
  });
  window.addEventListener("hashchange", function () { draw(); });
  setInterval(function () { if (document.body.dataset.page === "till" && Orders.open().length) draw(); }, 30000);
  draw(); refreshLedger();
})();
