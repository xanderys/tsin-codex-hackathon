// Explain my account: a period's transfers grouped by dish, with the bank-checked share. Plain sums, no model.
(function (root) {
  var NONE = "No item recorded";

  function isCash(e, m) { return e.type === "income" && (e.status === "manual" || !!(m && m.cash)); }

  // Dishes for one entry: [{ name, qty, amount }] whose amounts add up to the entry amount.
  function dishes(e, m) {
    var list = m && m.items && m.items.length ? m.items : null;
    if (list) {
      var w = list.map(function (i) { return (Number(i.price) || 0) * (Number(i.qty) || 1); }), sum = w.reduce(function (a, b) { return a + b; }, 0);
      if (!sum) { w = list.map(function () { return 1; }); sum = list.length; }
      var left = e.amount;
      return list.map(function (i, k) {
        var a = k === list.length - 1 ? left : Math.round(e.amount * w[k] / sum * 100) / 100;
        left -= a; return { name: i.name || NONE, qty: Number(i.qty) || 1, amount: a };
      });
    }
    if (m && m.itemName) return [{ name: m.itemName, qty: m.qty || 1, amount: e.amount }];
    return [{ name: NONE, qty: 1, amount: e.amount, none: true }];
  }

  // rows: ledger entries, side: sales map, from: ms start, to: ms end (exclusive).
  function explain(rows, side, from, to) {
    var live = rows.filter(function (e) {
      var t = Date.parse(e.time), m = side[e.id];
      return e.type === "income" && e.status !== "rejected" && !(m && m.removed) && t >= from && t < to;
    });
    var cash = live.filter(function (e) { return isCash(e, side[e.id]); });
    var tr = live.filter(function (e) { return !isCash(e, side[e.id]); });
    var total = 0, by = {}, none = { count: 0, total: 0 }, hours = {}, checked = 0, src = {};
    tr.forEach(function (e) {
      var m = side[e.id], h = new Date(e.time).getHours();
      total += e.amount; hours[h] = (hours[h] || 0) + 1;
      if (e.status === "confirmed") { checked++; src[m && m.source === "easyslip" ? "EasySlip" : "demo bank"] = 1; }
      dishes(e, m).forEach(function (d) {
        if (d.none) { none.count++; none.total += d.amount; return; }
        var o = by[d.name] || (by[d.name] = { name: d.name, count: 0, total: 0 });
        o.count += d.qty; o.total += d.amount;
      });
    });
    var list = Object.keys(by).map(function (k) { return by[k]; }).sort(function (a, b) { return b.total - a.total; });
    var busy = null;
    Object.keys(hours).forEach(function (h) { if (!busy || hours[h] > busy.n) busy = { hour: Number(h), n: hours[h] }; });
    return {
      transfers: tr, count: tr.length, total: total, dishes: list, none: none,
      cash: { count: cash.length, total: cash.reduce(function (s, e) { return s + e.amount; }, 0) },
      checked: checked, share: tr.length ? checked / tr.length : 0, source: Object.keys(src).sort().join(" and ") || "demo bank", busy: busy
    };
  }

  var api = { explain: explain, dishes: dishes, NONE: NONE };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.Explain = api;
  if (typeof document === "undefined" || !document.getElementById("per")) return;

  var $ = function (id) { return document.getElementById(id); };
  var baht = function (n) { return "฿" + (Math.round(n * 100) / 100).toLocaleString("en-GB", { maximumFractionDigits: 2 }); };
  var pct = function (x) { return Math.round(x * 100) + "%"; };
  var dl = function (ms) { return new Date(ms).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }); };
  var hh = function (h) { return String(h).padStart(2, "0") + ":00"; };
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };
  var days = 1, token = 0;

  function bounds() {
    var d = new Date(); d.setHours(0, 0, 0, 0);
    return { from: d.getTime() - (days - 1) * 864e5, to: d.getTime() + 864e5 };
  }

  function render() {
    var rows = Ledger.all(), tok = ++token;
    $("who").textContent = "Nong Mali Kitchen";
    Array.prototype.forEach.call(document.querySelectorAll("#per [data-p]"), function (b) { b.setAttribute("aria-pressed", String(Number(b.getAttribute("data-p")) === days)); });
    $("empty").hidden = !!rows.length; $("per").hidden = !rows.length;
    $("none").hidden = true; $("body").hidden = true;
    if (!rows.length) return;
    var b = bounds(), x = explain(rows, Sales.all(), b.from, b.to), per = days === 1 ? "Today" : "Last " + days + " days";
    if (!x.count) {
      $("none").hidden = false;
      $("none-cash").textContent = x.cash.count ? "Cash, self-reported: " + x.cash.count + (x.cash.count === 1 ? " sale, " : " sales, ") + baht(x.cash.total) : "";
      return;
    }
    $("body").hidden = false;
    $("total-label").textContent = per;
    $("count").textContent = x.count + (x.count === 1 ? " transfer" : " transfers");
    $("total").textContent = baht(x.total);
    $("period").textContent = days === 1 ? dl(b.from) : dl(b.from) + " to " + dl(b.to - 864e5);
    var line = function (n, c, t) { return "<tr><td>" + esc(n) + "</td><td>" + c + "</td><td>" + baht(t) + "</td><td>" + pct(t / x.total) + "</td></tr>"; };
    $("dishes").innerHTML = x.dishes.map(function (d) { return line(d.name, d.count, d.total); }).join("") + (x.none.count ? line(NONE, x.none.count, x.none.total) : "");
    $("cash").textContent = x.cash.count ? "Cash, self-reported, not in this table: " + x.cash.count + (x.cash.count === 1 ? " sale, " : " sales, ") + baht(x.cash.total) : "";
    $("checked").textContent = pct(x.share);
    $("checked-note").textContent = x.checked + " of " + x.count + (x.count === 1 ? " transfer" : " transfers") + " checked by " + x.source + ".";
    $("busy").textContent = x.busy ? hh(x.busy.hour) : "None";
    var head = rows[rows.length - 1].hash, fp = LedgerSeed.sha256([head, days, b.from, x.count, x.total].join("|"));
    $("fp").textContent = fp.slice(0, 16);
    var q = qrcode(0, "M"); q.addData(fp); q.make(); $("qr").innerHTML = q.createSvgTag({ cellSize: 3, margin: 0, scalable: true });
    var sv = $("qr").querySelector("svg"); if (sv) sv.style.cssText = "width:96px;height:96px;background:#fff;border-radius:14px;padding:4px;display:block;box-sizing:content-box";
    $("verdict").textContent = ""; $("intact").textContent = "Checking";
    Ledger.verify().then(function (v) {
      if (tok !== token) return;
      $("verdict").textContent = v.ok ? "Intact" : "Broken"; $("verdict").className = "verdict " + (v.ok ? "pass" : "fail");
      $("intact").textContent = v.ok ? "Record intact: " + v.count + (v.count === 1 ? " entry" : " entries") + ", chain verified" : "Record broken at entry " + (v.index + 1);
    });
  }

  $("per").addEventListener("click", function (e) { var pb = e.target.closest("[data-p]"), p = pb && pb.getAttribute("data-p"); if (p) { days = Number(p); render(); } });
  $("sample").addEventListener("click", function () { LedgerSeed.load(90); days = 90; render(); });
  $("print").addEventListener("click", function () { window.print(); });
  render();
})(typeof window !== "undefined" ? window : globalThis);
