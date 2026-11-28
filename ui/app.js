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

  // Ledger: add a cost from a receipt photo. The owner confirms every field.
  (function () {
    var photo = $("l-photo"), form = $("cost-form"), note = $("l-result");
    if (!photo || !form) return;
    var MK = "ledger.merchants";
    photo.addEventListener("change", function () {
      var f = photo.files[0]; photo.value = ""; if (!f) return;
      note.textContent = "Reading..."; note.className = "bar-note";
      Vision.read("receipt", f).then(function (r) {
        $("c-merchant").value = r.merchant || ""; $("c-date").value = r.date || ""; $("c-total").value = r.total != null ? r.total : "";
        form.hidden = false; note.textContent = "";
      }).catch(function (e) { note.textContent = e.message; note.className = "bar-note bad"; });
    });
    $("c-cancel").addEventListener("click", function () { form.hidden = true; });
    $("c-save").addEventListener("click", function () {
      var amt = parseFloat($("c-total").value.replace(/,/g, "")), d = $("c-date").value;
      if (!(amt > 0)) { note.textContent = "Enter the total"; note.className = "bar-note bad"; return; }
      var e = { type: "cost", amount: amt, status: "manual" };
      if (d) e.time = new Date(d + "T12:00:00").toISOString();
      Ledger.add(e).then(function (entry) {
        var m = {}; try { m = JSON.parse(localStorage.getItem(MK)) || {}; } catch (x) {}
        m[entry.id] = $("c-merchant").value.trim(); localStorage.setItem(MK, JSON.stringify(m));
        form.hidden = true; note.textContent = "Saved"; note.className = "bar-note";
      });
    });
  })();
})();
