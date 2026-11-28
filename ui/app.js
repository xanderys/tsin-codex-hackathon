// Sample app logic. Fictional data, baht. Replace DEBTS with real data later.
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var baht = function (n) { return "฿" + Math.round(n).toLocaleString("en-GB"); };

  // loan: amount borrowed, pay: each payment, n: payments, ppy: payments per year, left: payments remaining.
  // rate: nominal yearly rate for revolving debt (no fixed schedule).
  var DEBTS = [
    { id: "daily", name: "Daily collection loan", short: "DC", hue: 28, kind: "Informal", loan: 10000, pay: 120, n: 100, ppy: 365, left: 62, next: "Tomorrow", day: 1 },
    { id: "card", name: "Credit card", short: "CC", hue: 215, kind: "Revolving", balance: 38000, rate: 0.16, monthly: 12, pay: 1900, ppy: 12, next: "Mon 1 Dec", day: 3 },
    { id: "pico", name: "Pico finance loan", short: "PF", hue: 150, kind: "Instalment", loan: 20000, pay: 2100, n: 12, ppy: 12, left: 8, next: "Fri 5 Dec", day: 7 }
  ];

  // Periodic rate that makes the discounted payments equal the amount borrowed (bisection).
  function periodicRate(loan, pay, n) {
    var lo = 0, hi = 1;
    for (var k = 0; k < 80; k++) {
      var r = (lo + hi) / 2, pv = r === 0 ? pay * n : pay * (1 - Math.pow(1 + r, -n)) / r;
      if (pv > loan) lo = r; else hi = r;
    }
    return (lo + hi) / 2;
  }

  DEBTS.forEach(function (d) {
    if (d.loan) {
      d.r = periodicRate(d.loan, d.pay, d.n);
      d.eff = Math.pow(1 + d.r, d.ppy) - 1;
      d.balance = d.r === 0 ? d.pay * d.left : d.pay * (1 - Math.pow(1 + d.r, -d.left)) / d.r;
      d.totalCost = d.pay * d.n - d.loan;
    } else {
      d.eff = Math.pow(1 + d.rate / d.monthly, d.monthly) - 1;
    }
    d.yearly = d.balance * d.eff;
  });

  var total = DEBTS.reduce(function (s, d) { return s + d.yearly; }, 0);
  var owed = DEBTS.reduce(function (s, d) { return s + d.balance; }, 0);
  var pct = function (x) { return (x * 100).toFixed(x > 1 ? 0 : 1) + "%"; };
  var mark = function (d, cls) { return '<span class="mark ' + (cls || "") + '" style="--h:' + d.hue + '">' + d.short + "</span>"; };

  // Home
  $("headline").textContent = baht(total);
  $("headline-note").textContent = baht(owed) + " owed across " + DEBTS.length + " debts";
  $("cards").innerHTML = DEBTS.map(function (d) {
    return '<button class="card glass" data-debt="' + d.id + '" type="button" style="text-align:left;border:0">' +
      '<span class="card-name">' + d.name + '</span><span class="card-amt">' + baht(d.balance) + '</span>' +
      '<span class="card-note">' + pct(d.eff) + ' a year</span></button>';
  }).join("");

  var days = {};
  DEBTS.slice().sort(function (a, b) { return a.day - b.day; }).forEach(function (d) { (days[d.day] = days[d.day] || { label: d.next, items: [] }).items.push(d); });
  $("upcoming").innerHTML = Object.keys(days).map(function (k) {
    var g = days[k], sum = g.items.reduce(function (s, d) { return s + d.pay; }, 0);
    return '<div class="day"><span>' + g.label + '</span><span class="day-net">' + baht(sum) + ' due</span></div>' +
      '<div class="group glass">' + g.items.map(function (d) { return row(d, baht(d.pay), "payment"); }).join("") + "</div>";
  }).join("");

  function row(d, amt, sub) {
    return '<div class="item"><div class="row" data-debt="' + d.id + '" role="button" tabindex="0">' + mark(d) +
      '<div class="m">' + d.name + "<small>" + sub + '</small></div><div class="a">' + amt + "<em>" + pct(d.eff) + " a year</em></div></div></div>";
  }

  // Debts
  $("debt-list").innerHTML = DEBTS.map(function (d) { return row(d, baht(d.balance), d.kind); }).join("");

  // Plan
  var order = DEBTS.slice().sort(function (a, b) { return b.eff - a.eff; });
  $("plan-list").innerHTML = order.map(function (d, i) { return row(d, "#" + (i + 1), i === 0 ? "pay extra here" : "minimum only"); }).join("");
  $("plan-save").innerHTML = baht(order[0].yearly) + "<small>a year, if the first debt is cleared</small>";

  // Detail sheet
  var sheet = $("sheet");
  function openSheet(id) {
    var d = DEBTS.filter(function (x) { return x.id === id; })[0]; if (!d) return;
    var m = $("sheet-mark"); m.className = "mark"; m.style.setProperty("--h", d.hue); m.textContent = d.short;
    $("sheet-amt").textContent = baht(d.balance); $("sheet-name").textContent = d.name; $("sheet-when").textContent = "Next payment " + d.next;
    var rows = [["Type", d.kind], ["Effective yearly rate", pct(d.eff)], ["Cost over a year", baht(d.yearly)], ["Payment", baht(d.pay) + (d.ppy === 365 ? " a day" : " a month")]];
    if (d.loan) rows.push(["Borrowed", baht(d.loan)], ["Extra paid over the loan", baht(d.totalCost)], ["Payments left", String(d.left)]);
    else rows.push(["Stated rate", pct(d.rate) + " a year"]);
    $("sheet-rows").innerHTML = rows.map(function (r) { return "<div><dt>" + r[0] + "</dt><dd>" + r[1] + "</dd></div>"; }).join("");
    sheet.hidden = false; requestAnimationFrame(function () { sheet.classList.add("in"); });
  }
  function closeSheet() { sheet.classList.remove("in"); setTimeout(function () { sheet.hidden = true; }, 250); }
  document.addEventListener("click", function (e) {
    var t = e.target.closest("[data-debt]"); if (t) openSheet(t.dataset.debt);
    else if (e.target === sheet || e.target.closest("#sheet-close")) closeSheet();
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && !sheet.hidden) closeSheet();
    if (e.key === "Enter" && e.target.dataset && e.target.dataset.debt) openSheet(e.target.dataset.debt);
  });

  // Tabs
  function show(name) {
    if (!$(name)) name = "home";
    document.querySelectorAll(".page").forEach(function (p) { p.hidden = p.id !== name; });
    document.querySelectorAll(".tabs a").forEach(function (a) { if (a.dataset.tab === name) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); });
    window.scrollTo(0, 0);
  }
  window.addEventListener("hashchange", function () { show(location.hash.slice(1)); });
  show(location.hash.slice(1));

  // Verify
  function check() {
    var r = PromptPay.parse($("qr-input").value);
    $("qr-result").hidden = false;
    var v = $("qr-verdict"); v.textContent = r.crcPass ? "Checksum pass" : "Checksum fail"; v.className = "verdict " + (r.crcPass ? "pass" : "fail");
    var rows = [["Payee type", r.payeeType || "Not found"], ["Payee ID", r.payeeId || "Not found"],
      ["Amount", r.amount === null ? "Not set (payer types it)" : r.amount.toFixed(2) + " " + (r.currency || "")], ["Country", r.country || "Not found"],
      ["Type", r.initiation || "Not found"], ["Checksum", r.crcGiven ? r.crcGiven + (r.crcPass ? "" : " (expected " + r.crcExpected + ")") : "Missing"]];
    $("qr-rows").innerHTML = rows.map(function (x) { return "<div><dt>" + x[0] + "</dt><dd>" + x[1] + "</dd></div>"; }).join("");
    $("qr-errors").textContent = r.errors.join(". ");
  }
  $("qr-check").addEventListener("click", check);
  $("qr-sample").addEventListener("click", function () { $("qr-input").value = PromptPay.TEST_VECTOR; check(); });
})();
