// Ask: facts and insight cards are computed here in plain code; the model only words an answer from the facts.
(function (root) {
  var DAY = 864e5, WD = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  var E = root.Explain || require("./explain.js");
  var F = root.Flags || (typeof require !== "undefined" ? require("./flags.js") : null);

  function r2(n) { return Math.round(n * 100) / 100; }
  function r0(n) { return Math.round(n); }
  function pct(a, b) { return b ? Math.round(a / b * 100) : 0; }
  function pad(n) { return String(n).padStart(2, "0"); }
  function dkey(t) { var d = new Date(t); return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function dl(t) { return new Date(t).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }).replace(",", ""); }
  function hh(h) { return pad(h) + ":00"; }
  function baht(n) { return "฿" + r2(n).toLocaleString("en-GB", { maximumFractionDigits: 2 }); }

  // rows: ledger entries, side: sales map, orders: till orders, now: ms. Returns null with no sales.
  function facts(rows, side, orders, now) {
    side = side || {}; now = now || Date.now();
    var live = function (e) { var m = side[e.id]; return e.status !== "rejected" && !(m && m.removed); };
    var inc = rows.filter(function (e) { return e.type === "income" && live(e); }).map(function (e) {
      var m = side[e.id], cash = e.status === "manual" || !!(m && m.cash);
      return { e: e, m: m, t: Date.parse(e.time), a: Number(e.amount) || 0, cash: cash, un: !cash && e.status !== "confirmed" };
    });
    if (!inc.length) return null;
    var costs = rows.filter(function (e) { return e.type === "cost" && live(e); }).map(function (e) { return { t: Date.parse(e.time), a: Number(e.amount) || 0 }; });
    var sod = new Date(now); sod.setHours(0, 0, 0, 0); sod = sod.getTime();
    var end = sod + DAY, first = inc.reduce(function (m, x) { return Math.min(m, x.t); }, Infinity);

    function period(from, to) {
      var s = 0, n = 0, u = 0, c = 0;
      inc.forEach(function (x) { if (x.t >= from && x.t < to) { s += x.a; n++; if (x.un) u += x.a; } });
      costs.forEach(function (x) { if (x.t >= from && x.t < to) c += x.a; });
      return { sales: r2(s), count: n, avgSale: n ? r0(s / n) : 0, notConfirmed: r2(u), costs: r2(c), net: r2(s - u - c) };
    }
    function dishes(from, to) {
      var by = {}, tot = 0, units = 0;
      inc.forEach(function (x) {
        if (x.t < from || x.t >= to) return;
        E.dishes(x.e, x.m).forEach(function (d) {
          var o = by[d.name] || (by[d.name] = { name: d.name, units: 0, income: 0 });
          o.units += d.qty; o.income += d.amount; tot += d.amount; units += d.qty;
        });
      });
      return Object.keys(by).map(function (k) {
        var o = by[k];
        return { name: o.name, units: o.units, income: r2(o.income), incomeSharePct: pct(o.income, tot), unitSharePct: pct(o.units, units), avgPrice: r0(o.income / o.units) };
      }).sort(function (a, b) { return b.income - a.income; });
    }

    var H = {}, D = {};
    inc.forEach(function (x) {
      var h = new Date(x.t).getHours(), k = dkey(x.t);
      var o = H[h] || (H[h] = { n: 0, v: 0 }); o.n++; o.v += x.a;
      var d = D[k] || (D[k] = { t: x.t, n: 0, v: 0 }); d.n++; d.v += x.a;
    });
    var hk = Object.keys(H).map(Number).sort(function (a, b) { return a - b; }), hours = [];
    for (var h = hk[0]; h <= hk[hk.length - 1]; h++) hours.push({ hour: hh(h), sales: H[h] ? H[h].n : 0, income: H[h] ? r2(H[h].v) : 0 });
    var busiest = hours.reduce(function (a, b) { return b.sales > a.sales ? b : a; });
    var quietest = hours.reduce(function (a, b) { return b.sales < a.sales ? b : a; });

    var dk = Object.keys(D).sort(), W = {}, today = dkey(now);
    dk.forEach(function (k) { var w = new Date(D[k].t).getDay(), o = W[w] || (W[w] = { d: 0, n: 0, v: 0 }); o.d++; o.n += D[k].n; o.v += D[k].v; });
    var weekdays = Object.keys(W).map(function (w) { return { day: WD[w], daysTraded: W[w].d, sales: W[w].n, income: r2(W[w].v), avgPerDay: r0(W[w].v / W[w].d) }; });
    var wk = weekdays.filter(function (w) { return w.daysTraded >= 3; });
    var dayOut = function (k) { return { date: dl(D[k].t), sales: D[k].n, income: r2(D[k].v) }; };
    var past = dk.filter(function (k) { return k !== today; }), pool = past.length ? past : dk;
    var bestK = dk.reduce(function (a, b) { return D[b].v > D[a].v ? b : a; });
    var worstK = pool.reduce(function (a, b) { return D[b].v < D[a].v ? b : a; });
    var last14 = [];
    for (var i = 13; i >= 0; i--) {
      var t = sod - i * DAY, k = dkey(t + DAY / 2);
      last14.push(D[k] ? dayOut(k) : { date: dl(t + DAY / 2), sales: 0, income: 0 });
    }

    var all = period(0, end), p7 = period(sod - 6 * DAY, end), pp = period(sod - 13 * DAY, sod - 6 * DAY);
    var sum = function (l) { return r2(l.reduce(function (s, x) { return s + x.a; }, 0)); };
    var cash = inc.filter(function (x) { return x.cash; }), un = inc.filter(function (x) { return x.un; });
    var conf = inc.filter(function (x) { return !x.cash && !x.un; });
    var rej = rows.filter(function (e) { return e.type === "income" && e.status === "rejected"; });
    var S = {};
    inc.forEach(function (x) {
      var n = ((x.m || {}).senderName || "").trim(); if (!n) return;
      var o = S[n.toLowerCase()] || (S[n.toLowerCase()] = { name: n, payments: 0, total: 0 }); o.payments++; o.total += x.a;
    });
    var payers = Object.keys(S).map(function (k) { S[k].total = r2(S[k].total); return S[k]; });
    var open = (orders || []).filter(function (o) { return o.status === "open"; });
    var checks = { flagged: 0, flaggedTotal: 0, details: [] };
    try {
      var fr = F.run(rows, side, null, { menu: root.Menu ? root.Menu.get().map(function (m) { return m.price; }) : [] });
      checks.flagged = fr.summary.count; checks.flaggedTotal = r2(fr.summary.flagged);
      checks.details = fr.flags.slice(0, 3).map(function (f) { return f.rule + ": " + f.detail; }).concat(fr.notes.slice(0, 2).map(function (f) { return f.rule + ": " + f.detail; }));
    } catch (x) {}

    return {
      currency: "Thai baht",
      today: dl(now),
      defs: "sales = all recorded sales, cash and transfers, not counting rejected ones. notConfirmed = transfers the bank has not confirmed yet. net = sales minus notConfirmed minus costs. last7 = the last 7 days including today; prev7 = the 7 days before that.",
      record: { from: dl(first), to: dl(inc.reduce(function (m, x) { return Math.max(m, x.t); }, 0)), daysTraded: dk.length, avgPerTradedDay: r0(all.sales / dk.length) },
      periods: { today: period(sod, end), last7: p7, prev7: pp, last30: period(sod - 29 * DAY, end), wholeRecord: all },
      trend: { last7: p7.sales, prev7: pp.sales, changePct: pp.sales ? Math.round((p7.sales - pp.sales) / pp.sales * 100) : null, direction: p7.sales > pp.sales ? "up" : p7.sales < pp.sales ? "down" : "flat" },
      dishesLast7: dishes(sod - 6 * DAY, end),
      dishesWholeRecord: dishes(first, end),
      hours: hours, busiestHour: busiest, quietestHour: quietest,
      weekdays: weekdays,
      bestWeekday: wk.length ? wk.reduce(function (a, b) { return b.avgPerDay > a.avgPerDay ? b : a; }) : null,
      worstWeekday: wk.length ? wk.reduce(function (a, b) { return b.avgPerDay < a.avgPerDay ? b : a; }) : null,
      bestDay: dayOut(bestK), worstDay: dayOut(worstK), last14Days: last14,
      money: {
        confirmedTransfers: { count: conf.length, total: sum(conf) },
        notConfirmed: { count: un.length, total: sum(un), oldest: un.length ? dl(un.reduce(function (m, x) { return Math.min(m, x.t); }, Infinity)) : null },
        cash: { count: cash.length, total: sum(cash) },
        rejected: { count: rej.length, total: r2(rej.reduce(function (s, e) { return s + (Number(e.amount) || 0); }, 0)) },
        cashSharePct: pct(sum(cash), all.sales), transferSharePct: all.sales ? 100 - pct(sum(cash), all.sales) : 0
      },
      payers: {
        named: payers.reduce(function (s, p) { return s + p.payments; }, 0),
        repeat: payers.filter(function (p) { return p.payments > 1; }).sort(function (a, b) { return b.total - a.total; }).slice(0, 5)
      },
      openOrders: { count: open.length, total: r2(open.reduce(function (s, o) { return s + (Number(o.total) || 0); }, 0)) },
      checks: checks
    };
  }

  // Up to four cards, each { key, glyph, label, figure, tone, text, ask }.
  function insights(f) {
    if (!f) return [];
    var out = [], t = f.trend, ds = f.dishesWholeRecord.filter(function (d) { return d.name !== E.NONE; });
    if (t.changePct !== null && t.prev7 > 0) out.push({
      key: "trend", glyph: "trend", label: "Last 7 days", figure: (t.changePct > 0 ? "+" : "") + t.changePct + "%", tone: t.changePct < 0 ? "bad" : t.changePct > 0 ? "pos" : "",
      text: baht(t.last7) + " against " + baht(t.prev7) + " the week before.", ask: "My last 7 days are " + t.direction + " " + Math.abs(t.changePct) + "% on the week before. Why?"
    });
    if (ds.length) out.push({
      key: "best", glyph: "dish", label: "Best seller", figure: ds[0].incomeSharePct + "%",
      text: ds[0].name + " brings in " + ds[0].incomeSharePct + "% of your sales.", ask: ds[0].name + " brings in " + ds[0].incomeSharePct + "% of my sales over the whole record. What does that mean for the stall?"
    });
    var low = ds.filter(function (d) { return d.unitSharePct - d.incomeSharePct >= 5; }).sort(function (a, b) { return (b.unitSharePct - b.incomeSharePct) - (a.unitSharePct - a.incomeSharePct); })[0];
    if (low) out.push({
      key: "low", glyph: "tag", label: "Sells, earns little", figure: low.incomeSharePct + "%",
      text: low.name + " is " + low.unitSharePct + "% of what you serve and " + low.incomeSharePct + "% of the money.", ask: low.name + " is " + low.unitSharePct + "% of what I serve but " + low.incomeSharePct + "% of the money over the whole record. What should I do?"
    });
    var u = f.money.notConfirmed;
    if (u.count) out.push({
      key: "wait", glyph: "clock", label: "Not confirmed", figure: baht(u.total), tone: "warn",
      text: u.count + (u.count === 1 ? " transfer has" : " transfers have") + " not been confirmed by the bank.", ask: "I have transfers the bank has not confirmed. What should I do?"
    });
    var q = f.quietestHour, b = f.busiestHour;
    if (q && b && q.hour !== b.hour) out.push({
      key: "quiet", glyph: "pause", label: "Quiet hour", figure: q.hour,
      text: q.sales + " sales at " + q.hour + " against " + b.sales + " at " + b.hour + ".", ask: "My quiet hour is " + q.hour + ". How should I use it?"
    });
    var w = f.worstWeekday;
    if (w && f.bestWeekday && w.day !== f.bestWeekday.day) out.push({
      key: "day", glyph: "calendar", label: "Slow day", figure: w.day,
      text: baht(w.avgPerDay) + " on a " + w.day + " against " + baht(f.bestWeekday.avgPerDay) + " on a " + f.bestWeekday.day + ".", ask: "Why is " + w.day + " my slow day and what can I do?"
    });
    return out.slice(0, 4);
  }

  var api = { facts: facts, insights: insights };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.Ask = api;
  if (typeof document === "undefined" || !document.getElementById("thread")) return;

  var $ = function (id) { return document.getElementById(id); };
  var el = function (tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  var calm = root.matchMedia && root.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var data = null, turns = [], busy = false;

  function load() {
    var orders = []; try { orders = JSON.parse(localStorage.getItem("orders")) || []; } catch (x) {}
    data = facts(Ledger.all(), root.Sales ? Sales.all() : {}, orders);
    $("empty").hidden = !!data; $("main").hidden = !data; $("form").hidden = !data;
    if (!data) return;
    $("span").textContent = data.record.from + " to " + data.record.to + ", " + data.periods.wholeRecord.count + " sales";
    var box = $("cards"); box.textContent = "";
    insights(data).forEach(function (c) {
      var b = el("button", "ins"); b.type = "button";
      var l = el("span", "ins-l", c.label); l.setAttribute("data-glyph", c.glyph); l.setAttribute("data-glyph-size", "18");
      b.appendChild(l); b.appendChild(el("span", "ins-f" + (c.tone ? " " + c.tone : ""), c.figure)); b.appendChild(el("span", "ins-t", c.text));
      b.addEventListener("click", function () { ask(c.ask); });
      box.appendChild(b);
    });
    Ledger.verify().then(function (v) { data.checks.chain = v.ok ? "intact" : "broken"; });
  }

  function pills(box, list) {
    box.textContent = "";
    list.forEach(function (q) {
      var b = el("button", "pill-act sug", q); b.type = "button";
      b.addEventListener("click", function () { ask(q); });
      box.appendChild(b);
    });
  }

  function fill(turn, res) {
    var a = turn.querySelector(".ans"); a.className = "ans"; a.textContent = "";
    a.appendChild(el("p", "ans-a", res.answer));
    if (res.figures && res.figures.length) {
      var figs = el("div", "figs");
      res.figures.forEach(function (g) { var s = el("span", "fig"); s.appendChild(el("small", "", g.label)); s.appendChild(el("b", "", g.value)); figs.appendChild(s); });
      a.appendChild(figs);
    }
    Array.prototype.forEach.call(document.querySelectorAll(".turn .next"), function (n) { n.remove(); });
    if (res.followups && res.followups.length) { var nx = el("div", "next"); pills(nx, res.followups); turn.appendChild(nx); }
  }

  function fail(turn, q) {
    var a = turn.querySelector(".ans"); a.className = "ans off"; a.textContent = "";
    var p = el("p", "ans-a", navigator.onLine === false ? "You are offline. The cards above still hold." : "No answer came back.");
    p.setAttribute("data-glyph", "warning"); a.appendChild(p);
    var b = el("button", "pill-act", "Try again"); b.type = "button"; b.setAttribute("data-glyph", "reset");
    b.addEventListener("click", function () { if (!busy) send(turn, q); });
    a.appendChild(b);
  }

  function send(turn, q) {
    busy = true; $("go").disabled = true;
    var a = turn.querySelector(".ans"); a.className = "ans wait"; a.textContent = "";
    a.setAttribute("aria-busy", "true");
    a.appendChild(el("p", "ans-a", "Reading your record")); a.appendChild(el("i", "sweep"));
    var done = function () { busy = false; $("go").disabled = false; a.removeAttribute("aria-busy"); };
    var ctl = root.AbortController ? new AbortController() : null, timer = setTimeout(function () { if (ctl) ctl.abort(); }, 60000);
    fetch("/api/read", {
      method: "POST", headers: { "content-type": "application/json" }, signal: ctl ? ctl.signal : undefined,
      body: JSON.stringify({ kind: "ask", question: q, facts: data, history: turns.slice(-3) })
    }).then(function (r) { return r.json().then(function (j) { if (!r.ok || !j.answer) throw new Error(j.error || "No answer"); return j; }); })
      .then(function (j) { clearTimeout(timer); done(); turns.push({ q: q, a: j.answer }); fill(turn, j); })
      .catch(function () { clearTimeout(timer); done(); fail(turn, q); });
  }

  function ask(q) {
    q = String(q || "").trim().slice(0, 300);
    if (!q || busy || !data) return;
    $("try").hidden = true;
    var turn = el("article", "turn"); turn.appendChild(el("h2", "ask-q", q)); turn.appendChild(el("div", "ans"));
    $("thread").appendChild(turn);
    send(turn, q);
    requestAnimationFrame(function () { turn.classList.add("in"); turn.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" }); });
  }

  $("form").addEventListener("submit", function (e) {
    e.preventDefault();
    if (busy) return;
    var v = $("q").value; $("q").value = ""; ask(v);
  });
  pills($("try-list"), ["What sold best this week?", "When am I busiest?", "How much did I really make?", "What should I cook less of?"]);
  $("sample").addEventListener("click", function () { LedgerSeed.load(90); load(); });

  // Voice only where the browser has speech recognition.
  var SR = root.SpeechRecognition || root.webkitSpeechRecognition, mic = $("mic");
  if (SR) {
    var rec = null;
    mic.hidden = false;
    mic.addEventListener("click", function () {
      if (rec) { rec.stop(); return; }
      rec = new SR(); rec.lang = navigator.language || "en-GB"; rec.interimResults = true;
      mic.setAttribute("aria-pressed", "true");
      rec.onresult = function (ev) {
        var txt = "", fin = false;
        for (var i = 0; i < ev.results.length; i++) { txt += ev.results[i][0].transcript; fin = fin || ev.results[i].isFinal; }
        $("q").value = txt;
        if (fin) { rec.stop(); $("q").value = ""; ask(txt); }
      };
      rec.onend = rec.onerror = function () { rec = null; mic.setAttribute("aria-pressed", "false"); };
      try { rec.start(); } catch (x) { rec = null; mic.setAttribute("aria-pressed", "false"); }
    });
  }

  load();
})(typeof window !== "undefined" ? window : globalThis);
