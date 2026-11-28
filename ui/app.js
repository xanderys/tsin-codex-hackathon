// Tabs, Debts and the cost form. Baht. Debts come only from loan notes the owner confirmed.
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var baht = function (n) { return "฿" + Math.round(n).toLocaleString("en-GB"); };

  // loan: amount received, pay: each payment, n: payments, ppy: payments per year, left: payments remaining.
  var DEBTS = [];

  // Periodic rate that makes the discounted payments equal the amount borrowed (bisection).
  function periodicRate(loan, pay, n) {
    var lo = 0, hi = 1;
    for (var k = 0; k < 80; k++) {
      var r = (lo + hi) / 2, pv = r === 0 ? pay * n : pay * (1 - Math.pow(1 + r, -n)) / r;
      if (pv > loan) lo = r; else hi = r;
    }
    return (lo + hi) / 2;
  }

  function prep(d) {
    if (d.loan) {
      d.r = periodicRate(d.loan, d.pay, d.n);
      d.eff = Math.pow(1 + d.r, d.ppy) - 1;
      d.balance = d.pay * d.left; d.apr = d.r * d.ppy;
      d.totalCost = d.pay * d.n - d.loan;
    } else {
      d.eff = Math.pow(1 + d.rate / d.monthly, d.monthly) - 1;
    }
    d.yearly = d.balance * d.eff;
  }
  DEBTS.forEach(prep);
  var NK = "debts.notes";
  try { (JSON.parse(localStorage.getItem(NK)) || []).forEach(function (d) { DEBTS.push(d); prep(d); }); } catch (x) {}
  var pct = function (x) { return (x * 100).toFixed(x > 1 ? 0 : 1) + "%"; };
  var mark = function (d, cls) { return '<span class="mark ' + (cls || "") + '" style="--h:' + d.hue + '">' + d.short + "</span>"; };

  // Today's takings, counted as the Ledger counts them: confirmed income, not rejected or removed.
  function takings() {
    if (!window.Ledger || !$("headline")) return;
    var today = new Date().toDateString(), side = window.Sales ? Sales.all() : {};
    var td = Ledger.all().filter(function (e) { return e.type === "income" && e.status !== "rejected" && !(side[e.id] && side[e.id].removed) && new Date(e.time).toDateString() === today; });
    var sum = function (a) { return a.reduce(function (s, e) { return s + e.amount; }, 0); };
    var conf = sum(td.filter(function (e) { return e.status === "confirmed"; })), unc = sum(td) - conf;
    $("headline").textContent = baht(conf);
    $("headline-note").textContent = td.length ? td.length + (td.length > 1 ? " sales" : " sale") + (unc ? ", " + baht(unc) + " not confirmed" : "") : "No sales yet today";
  }

  function render() {
    takings();
    var owed = DEBTS.reduce(function (s, d) { return s + d.balance; }, 0), days = {};
    DEBTS.slice().sort(function (a, b) { return a.day - b.day; }).forEach(function (d) { (days[d.day] = days[d.day] || { label: d.next, items: [] }).items.push(d); });
    $("upcoming").innerHTML = DEBTS.length ? '<div class="day"><span>Debts</span><span class="day-net">' + baht(owed) + " owed</span></div>" + Object.keys(days).map(function (k) {
      var g = days[k], sum = g.items.reduce(function (s, d) { return s + d.pay; }, 0);
      return '<div class="day"><span class="day-net">' + g.label + '</span><span class="day-net">' + baht(sum) + " due</span></div>" +
        '<div class="group glass">' + g.items.map(function (d) { return row(d, baht(d.pay), "payment"); }).join("") + "</div>";
    }).join("") : "";
    $("debt-list").hidden = !DEBTS.length;
    $("debt-list").innerHTML = DEBTS.map(function (d) { return row(d, baht(d.balance), d.kind); }).join("");
  }

  function row(d, amt, sub) {
    return '<div class="item"><div class="row" data-debt="' + d.id + '" role="button" tabindex="0">' + mark(d) +
      '<div class="m">' + d.name + "<small>" + sub + '</small></div><div class="a">' + amt + "<em>" + pct(d.apr != null ? d.apr : d.eff) + " a year</em></div></div></div>";
  }

  render();
  document.addEventListener("DOMContentLoaded", takings);

  $("reset").addEventListener("click", function () {
    if (!confirm("Clear all sales, costs, debts and menu changes?")) return;
    localStorage.clear(); location.replace(location.pathname);
  });

  // Detail sheet
  var sheet = $("sheet");
  function openSheet(id) {
    var d = DEBTS.filter(function (x) { return x.id === id; })[0]; if (!d) return;
    var m = $("sheet-mark"); m.className = "mark"; m.style.setProperty("--h", d.hue); m.textContent = d.short;
    $("sheet-amt").textContent = baht(d.balance); $("sheet-name").textContent = d.name; $("sheet-when").textContent = "Next payment " + d.next;
    var rows = [["Type", d.kind], ["Yearly rate", pct(d.apr != null ? d.apr : d.eff)], ["With compounding", pct(d.eff)], ["Payment", baht(d.pay) + (d.ppy === 365 ? " a day" : d.ppy === 52 ? " a week" : " a month")]];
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
    if (!$(name) || !$(name).classList.contains("page")) name = "till";
    var tab = name === "debts" ? "more" : name;
    document.querySelectorAll(".page").forEach(function (p) { p.hidden = p.id !== name; });
    document.querySelectorAll(".tabs a").forEach(function (a) { if (a.dataset.tab === tab) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); });
    document.body.dataset.page = name;
    window.scrollTo(0, 0);
  }
  window.addEventListener("hashchange", function () { show(location.hash.slice(1)); });
  show(location.hash.slice(1));

  // Debts: read a loan note. The model reads; note.js computes; the borrower confirms every field.
  (function () {
    var photo = $("n-photo"), form = $("n-form"), res = $("n-result"), note = $("n-note"), calc = null, fields = null;
    if (!photo) return;
    var num = function (id) { var v = parseFloat($(id).value.replace(/,/g, "")); return isNaN(v) ? null : v; };
    var put = function (id, v) { $(id).value = v != null ? v : ""; };
    function msg(t, bad) { note.textContent = t; note.className = "bar-note" + (bad ? " bad" : ""); }
    photo.addEventListener("change", function () {
      var f = photo.files[0]; photo.value = ""; if (!f) return;
      res.hidden = true; msg("Reading...");
      Vision.read("note", f).then(function (r) {
        put("n-lender", r.lender); put("n-principal", r.principal); put("n-repayment", r.repayment);
        put("n-every", r.repaymentEvery); put("n-periods", r.periods); put("n-fee", r.upfrontFee);
        form.hidden = false; msg(""); form.scrollIntoView({ block: "start" });
      }).catch(function (e) { msg(e.message, true); });
    });
    $("n-cancel").addEventListener("click", function () { form.hidden = true; res.hidden = true; });
    $("n-calc").addEventListener("click", function () {
      fields = { lender: $("n-lender").value.trim(), principal: num("n-principal"), repayment: num("n-repayment"), repaymentEvery: $("n-every").value, periods: num("n-periods"), upfrontFee: num("n-fee") };
      calc = Note.compute(fields);
      if (!calc) { msg("Fill in what was borrowed, each payment, how often and how many", true); res.hidden = true; return; }
      msg("");
      $("n-label").textContent = "You repay " + baht(calc.total) + " on " + baht(fields.principal) + ". That is";
      $("n-rate").textContent = pct(calc.apr) + " a year";
      $("n-cap").textContent = "The legal cap is " + Math.round(calc.capPersonal * 100) + "%. With compounding this is " + pct(calc.effective) + ".";
      var inc = {};
      (window.Ledger ? Ledger.all() : []).forEach(function (e) {
        var sm = window.Sales && Sales.get(e.id);
        if (e.type === "income" && e.status === "confirmed" && !(sm && sm.removed)) { var k = new Date(e.time).toDateString(); inc[k] = (inc[k] || 0) + e.amount; }
      });
      var ks = Object.keys(inc), avg = ks.length ? ks.reduce(function (t, k) { return t + inc[k]; }, 0) / ks.length : 0;
      $("n-share").textContent = avg > 0 ? "At your average daily income of " + baht(avg) + ", this takes " + (calc.perDay / avg * 100).toFixed(0) + "% of each day's takings." : "";
      res.hidden = false; res.scrollIntoView({ block: "start" });
    });
    $("n-add").addEventListener("click", function () {
      if (!calc) return;
      var every = fields.repaymentEvery, d = {
        id: "note" + Date.now().toString(36), name: fields.lender || "Informal loan", short: "IN", hue: 28, kind: "Informal",
        loan: calc.received, pay: fields.repayment, n: fields.periods, ppy: Note.PER_YEAR[every], left: fields.periods,
        next: every === "day" ? "Tomorrow" : every === "week" ? "In a week" : "In a month", day: every === "day" ? 1 : every === "week" ? 7 : 30
      };
      prep(d); DEBTS.push(d);
      var saved = []; try { saved = JSON.parse(localStorage.getItem(NK)) || []; } catch (x) {}
      saved.push(d); localStorage.setItem(NK, JSON.stringify(saved));
      render(); form.hidden = true; res.hidden = true; msg("Added");
    });
  })();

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
        form.hidden = false; note.textContent = ""; form.scrollIntoView({ block: "center" });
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
        window.dispatchEvent(new HashChangeEvent("hashchange")); // redraws the Ledger list and totals
      });
    });
  })();
})();
