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

  var api = { run: run, median: median, arc: arc };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.Flags = api;
})(typeof window !== "undefined" ? window : globalThis);
