/* Consistency checks against a stall's own record. Plain rules decide; no AI. Browser (window.Flags) and node (require). */
(function (root) {
  var DAY = 864e5, MIN_PRIOR = 30, MARGIN = 60, TICKET_MEDIAN = 5, TICKET_MENU = 10, SHARE = 0.2, STEP = 2, NO_STOCK = 5, MIN_COSTS = 5;

  function baht(n) { return "฿" + Math.round(n).toLocaleString("en-GB"); }
  function times(x) { var r = Math.round(x * 10) / 10; return String(r % 1 ? r.toFixed(1) : r); }
  function median(a) {
    if (!a.length) return 0;
    var s = a.slice().sort(function (x, y) { return x - y; }), m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }
  function mins(iso) { var d = new Date(iso); return d.getHours() * 60 + d.getMinutes(); }
  function hhmm(m) { m = ((Math.round(m) % 1440) + 1440) % 1440; return String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0"); }

  // Shortest arc of the clock holding 95% of the minutes. Handles stalls that trade past midnight.
  function arc(list) {
    var a = list.slice().sort(function (x, y) { return x - y; }), n = a.length, k = Math.ceil(n * 0.95), best = null;
    for (var i = 0; i < n; i++) {
      var s = a[i], e = a[(i + k - 1) % n], len = (e - s + 1440) % 1440;
      if (best === null || len < best.len) best = { start: s, len: len };
    }
    return best;
  }
  // An hour of slack either side, so a sale a few minutes early is not odd.
  function inside(m, r) {
    var d = (m - r.start + 1440) % 1440;
    return d <= r.len + MARGIN || d >= 1440 - MARGIN;
  }

  // entries: ledger entries. side: { id: { senderName, itemName, qty, menuPrice, removed } }. costs: cost entries (default: from entries).
  // opts: { menu: [prices], asOf: ms }. Returns { flags: [{ id, rule, detail }], notes: [{ rule, detail }], summary }.
  // Only confirmed income is judged, the same money the statement headline counts.
  function run(entries, side, costs, opts) {
    side = side || {}; opts = opts || {};
    var live = function (e) { return e.status !== "rejected" && !(side[e.id] && side[e.id].removed); };
    var sales = (entries || []).filter(function (e) { return e.type === "income" && e.status === "confirmed" && live(e); })
      .sort(function (a, b) { return Date.parse(a.time) - Date.parse(b.time); });
    var costList = (costs || (entries || []).filter(function (e) { return e.type === "cost"; })).filter(live);
    var out = { flags: [], notes: [], summary: { flagged: 0, count: 0, total: 0, share: 0 } };
    var total = sales.reduce(function (s, e) { return s + e.amount; }, 0);
    out.summary.total = total;
    if (sales.length <= MIN_PRIOR) return out;

    var dear = (opts.menu || []).reduce(function (m, p) { return Math.max(m, Number(p) || 0); }, 0);
    var name = function (e) { return ((side[e.id] || {}).senderName || "").trim(); };
    var bySender = {};
    sales.forEach(function (e) { var n = name(e).toLowerCase(); if (n) bySender[n] = (bySender[n] || 0) + e.amount; });

    var amounts = [], clock = [], hit = {};
    function add(e, rule, detail) { out.flags.push({ id: e.id, rule: rule, detail: detail }); hit[e.id] = e; }
    sales.forEach(function (e) {
      if (amounts.length >= MIN_PRIOR) {
        var med = median(amounts), r = arc(clock), m = mins(e.time), n = name(e);
        if (med > 0 && e.amount > TICKET_MEDIAN * med) add(e, "ticket size", baht(e.amount) + " is " + times(e.amount / med) + " times the median sale of " + baht(med));
        else if (dear > 0 && e.amount > TICKET_MENU * dear) add(e, "ticket size", baht(e.amount) + " is " + times(e.amount / dear) + " times the dearest menu item of " + baht(dear));
        if (!inside(m, r)) add(e, "off-hours", hhmm(m) + "; 95% of sales fall " + hhmm(Math.floor(r.start / 60) * 60) + " to " + hhmm(Math.ceil((r.start + r.len) / 60) * 60));
        if (n && bySender[n.toLowerCase()] > SHARE * total) add(e, "payer concentration", n + " sent " + baht(bySender[n.toLowerCase()]) + ", " + Math.round(bySender[n.toLowerCase()] / total * 100) + "% of income");
      }
      amounts.push(e.amount); clock.push(mins(e.time));
    });

    // Step-up: a week against the median of the eight weeks before it, for weeks ending in the last 30 days.
    var asOf = opts.asOf || Date.parse(sales[sales.length - 1].time), first = Date.parse(sales[0].time), wk = [];
    sales.forEach(function (e) {
      var k = Math.floor((asOf - Date.parse(e.time)) / (7 * DAY));
      if (k >= 0) wk[k] = (wk[k] || 0) + e.amount;
    });
    for (var k = 0; k * 7 < 30; k++) {
      if (asOf - 7 * (k + 9) * DAY < first) break;
      var tr = []; for (var j = k + 1; j <= k + 8; j++) tr.push(wk[j] || 0);
      var base = median(tr), cur = wk[k] || 0;
      if (base > 0 && cur > STEP * base) out.notes.push({ rule: "step-up", detail: "Week to " + new Date(asOf - 7 * k * DAY).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) + ": " + baht(cur) + " is " + times(cur / base) + " times the 8-week median of " + baht(base) });
    }

    // No stock: income far above what the recorded costs could buy.
    if (costList.length >= MIN_COSTS) {
      var c = costList.reduce(function (s, e) { return s + e.amount; }, 0);
      if (c > 0 && total > NO_STOCK * c) out.notes.push({ rule: "no stock", detail: baht(total) + " of income against " + baht(c) + " of recorded costs (" + times(total / c) + " times)" });
    }

    Object.keys(hit).forEach(function (id) { out.summary.flagged += hit[id].amount; out.summary.count++; });
    out.summary.share = total ? out.summary.flagged / total : 0;
    return out;
  }

  // Trade checks (decision 26). Pass thresholds, stated in the panel's small print.
  var T = { WINDOW: 7, NEAR: 0.1, DISHES: 10, TIED: 0.9, PAYERS: 20, TOP: 0.1, COSTED: 0.8 };
  var key = function (s) { return String(s || "").trim().toLowerCase(); };

  // Fewest menu dishes that add up to each amount in satang, up to T.DISHES of the dearest dish.
  function dishTable(prices) {
    var p = prices.map(function (x) { return Math.round(Number(x) * 100); }).filter(function (x) { return x > 0; });
    if (!p.length) return null;
    var max = Math.max.apply(null, p) * T.DISHES, t = new Uint8Array(max + 1).fill(255);
    t[0] = 0;
    for (var a = 1; a <= max; a++) for (var i = 0; i < p.length; i++) if (p[i] <= a && t[a - p[i]] + 1 < t[a]) t[a] = t[a - p[i]] + 1;
    return t;
  }

  // entries, side as in run(). payees: { costId: name }. opts: { menu: [prices] }.
  function trade(entries, side, payees, opts) {
    side = side || {}; payees = payees || {}; opts = opts || {};
    var live = function (e) { return e.status !== "rejected" && !(side[e.id] && side[e.id].removed); };
    var inc = (entries || []).filter(function (e) { return e.type === "income" && e.status === "confirmed" && live(e) && !(side[e.id] && side[e.id].cash); });
    var costs = (entries || []).filter(function (e) { return e.type === "cost" && live(e); });
    var total = inc.reduce(function (s, e) { return s + e.amount; }, 0), flags = [], hit = {};
    function add(e, rule, detail) { flags.push({ id: e.id, rule: rule, detail: detail, amount: e.amount, time: e.time, type: e.type }); if (e.type === "income") hit[e.id] = e.amount; }

    // 1. Round trip: money in from a name the stall also paid within the window, for a near amount.
    var paid = costs.filter(function (c) { return key(payees[c.id]); }), legs = {}, trips = 0;
    inc.forEach(function (e) {
      var n = key((side[e.id] || {}).senderName); if (!n) return;
      paid.forEach(function (c) {
        if (key(payees[c.id]) !== n) return;
        if (Math.abs(Date.parse(c.time) - Date.parse(e.time)) > T.WINDOW * DAY) return;
        if (Math.abs(c.amount - e.amount) > T.NEAR * Math.max(c.amount, e.amount)) return;
        var who = payees[c.id].trim();
        if (!legs[e.id]) { legs[e.id] = 1; trips++; add(e, "round trip", "From " + who + ", who was paid " + baht(c.amount) + " on " + new Date(c.time).toLocaleDateString("en-GB", { day: "numeric", month: "short" })); }
        if (!legs[c.id]) { legs[c.id] = 1; add(c, "round trip", "Paid to " + who + ", who sent " + baht(e.amount)); }
      });
    });

    // 2. No order behind it: no till order, the recorded dish does not price out, and no mix of up to T.DISHES menu dishes makes the amount.
    var table = dishTable(opts.menu || []), tied = 0;
    inc.forEach(function (e) {
      var m = side[e.id] || {}, c = Math.round(e.amount * 100);
      var ok = !!m.order || (m.menuPrice > 0 && m.qty > 0 && Math.abs(m.menuPrice * m.qty - e.amount) < 0.005) || (table && c < table.length && table[c] <= T.DISHES);
      if (ok) tied += e.amount; else add(e, "no order", "No till order, and no mix of up to " + T.DISHES + " menu dishes comes to " + baht(e.amount));
    });

    // 3. Payer spread, over income that carries a payer name.
    var by = {}, named = 0;
    inc.forEach(function (e) { var n = key((side[e.id] || {}).senderName); if (!n) return; by[n] = by[n] || { v: 0, k: 0 }; by[n].v += e.amount; by[n].k++; named += e.amount; });
    var ps = Object.keys(by).map(function (n) { return by[n]; }).sort(function (a, b) { return b.v - a.v; });
    var share = function (l) { return named ? l.reduce(function (s, x) { return s + x.v; }, 0) / named : 0; };

    // 4. Costs to match: income in seven-day weeks, counted back from the last sale, that hold at least one cost.
    var asOf = inc.reduce(function (m, e) { return Math.max(m, Date.parse(e.time)); }, 0), wk = function (t) { return Math.floor((asOf - Date.parse(t)) / (7 * DAY)); }, cw = {}, costed = 0;
    costs.forEach(function (c) { cw[wk(c.time)] = 1; });
    inc.forEach(function (e) { if (cw[wk(e.time)]) costed += e.amount; });

    var flagged = Object.keys(hit).reduce(function (s, id) { return s + hit[id]; }, 0);
    var r = {
      total: total, flags: flags, flagged: flagged, after: total - flagged, trips: trips, tripAmount: Object.keys(legs).reduce(function (s, id) { return s + (hit[id] || 0); }, 0),
      tied: total ? tied / total : 0, payers: ps.length, top: share(ps.slice(0, 1)), top3: share(ps.slice(0, 3)), once: share(ps.filter(function (x) { return x.k === 1; })), named: total ? named / total : 0,
      costed: total ? costed / total : 0
    };
    r.pass = { trip: !trips, tied: r.tied >= T.TIED, payers: r.payers >= T.PAYERS && r.top <= T.TOP, costed: r.costed >= T.COSTED };
    return r;
  }

  // The lender-facing panel, shared by the record and the statement. ring: true when the ring demo is laid over the record.
  function tradePanel(t, ring) {
    var pc = function (x) { return Math.round(x * 100) + "%"; };
    var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };
    var mark = function (ok) { return '<b class="verdict ' + (ok ? "pass" : "fail") + '">' + (ok ? "Pass" : "Check") + "</b>"; };
    var row = function (g, label, small, ok) { return '<div class="kv tc"><span data-glyph="' + g + '">' + label + (small ? "<small>" + small + "</small>" : "") + "</span>" + mark(ok) + "</div>"; };
    var n = Object.keys(t.pass).filter(function (k) { return !t.pass[k]; }).length;
    var by = {}, all = [];
    t.flags.forEach(function (f) { if (!by[f.id]) { by[f.id] = { amount: f.amount, time: f.time, type: f.type, why: [] }; all.push(by[f.id]); } by[f.id].why.push(f); });
    var list = all.sort(function (a, b) { return b.amount - a.amount; }).slice(0, 6);
    return '<div class="panel-head"><h2 data-glyph="shield">Trade checks</h2><span class="verdict ' + (n ? "fail" : "pass") + '">' + (n ? n + " to check" : "All pass") + "</span></div>" +
      (ring ? '<p class="bar-note" data-glyph="link">Ring demo: two transfers and one cost added in memory, not saved.</p>' : "") +
      row("link", "Round trips: " + t.trips, t.trips ? baht(t.tripAmount) + " came from someone the stall also paid" : "", t.pass.trip) +
      row("receipt", "Income tied to an order: " + pc(t.tied), "", t.pass.tied) +
      row("person", "Distinct payers: " + t.payers.toLocaleString("en-GB") + "<br>Largest payer: " + pc(t.top), "Top three " + pc(t.top3) + ", seen once " + pc(t.once), t.pass.payers) +
      row("cost", "Costs recorded against income: " + pc(t.costed), "", t.pass.costed) +
      '<div class="kv tc-after"><span data-glyph="paid">Income after checks' + (t.flagged ? "<small>" + baht(t.flagged) + " does not look like stall trade and is removed here. It is still in the headline.</small>" : "") + "</span><span>" + baht(t.after) + "</span></div>" +
      (list.length ? '<div class="group glass tc-list">' + list.map(function (f) {
        return '<div class="item"><div class="row"><div class="m">' + new Date(f.time).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) + (f.type === "cost" ? ", cost" : "") + "<small>" + f.why.map(function (w) { return '<span class="tag over">' + esc(w.rule) + "</span> " + esc(w.detail); }).join("<br>") + '</small></div><div class="a">' + baht(f.amount) + "</div></div></div>";
      }).join("") + (all.length > 6 ? '<div class="item"><div class="row"><div class="m">' + (all.length - 6) + " more</div></div></div>" : "") + "</div>" : "") +
      '<p class="legend">Pass when: no income comes back within ' + T.WINDOW + " days from someone the stall paid an amount within " + Math.round(T.NEAR * 100) + "% of it; at least " + pc(T.TIED) + " of income has a till order or a mix of up to " + T.DISHES + " menu dishes behind it; at least " + T.PAYERS + " payers and none above " + pc(T.TOP) + "; at least " + pc(T.COSTED) + " of income falls in a week with a cost recorded. Payer figures cover the " + pc(t.named) + " of income with a payer name.</p>";
  }

  var api = { run: run, trade: trade, tradePanel: tradePanel, median: median, arc: arc, T: T };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.Flags = api;
})(typeof window !== "undefined" ? window : globalThis);
