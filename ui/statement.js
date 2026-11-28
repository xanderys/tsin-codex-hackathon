/* Income statement: totals, chain check, fingerprint. Works in a browser and in node. */
(function (root) {
  var S = root.LedgerSeed || require('./demo/seed.js');
  var DAY = 864e5;

  var L = root.Ledger || require('./ledger.js');

  function readAll() { return L.all(); }

  // Resolves { ok, at, id, n } from Ledger.verify().
  function verify(rows) {
    return L.verify().then(function (r) { return { ok: r.ok, at: r.index, id: r.id, n: rows.length }; });
  }

  // Cash (side map cash: true) is its own self-reported line: never bank-checked income, never "not confirmed".
  function sideMap() { try { return root.Sales ? root.Sales.all() : {}; } catch (e) { return {}; } }
  function isCash(e, side) { var m = side[e.id]; return e.type === 'income' && !!(m && m.cash); }

  function compute(rows, side) {
    side = side || sideMap();
    var days = {}, t = { conf: 0, unconf: 0, cost: 0, cash: 0, cashN: 0 }, head = rows.length ? rows[rows.length - 1].hash : '';
    rows = rows.filter(function (e) { var m = side[e.id]; return e.status !== 'rejected' && !(m && m.removed); });
    rows.forEach(function (e) {
      var d = e.time.slice(0, 10), o = days[d] || (days[d] = { inc: 0 });
      if (isCash(e, side)) { t.cash += e.amount; t.cashN++; }
      else if (e.type === 'income') {
        if (e.status === 'confirmed') { o.inc += e.amount; t.conf += e.amount; } else t.unconf += e.amount;
      } else t.cost += e.amount;
    });
    var keys = Object.keys(days).sort();
    if (!keys.length) return null;
    var from = keys[0], to = keys[keys.length - 1];
    var span = Math.round((Date.parse(to) - Date.parse(from)) / DAY) + 1, series = [];
    for (var i = 0; i < span; i++) {
      var k = new Date(Date.parse(from) + i * DAY).toISOString().slice(0, 10);
      series.push({ d: k, v: days[k] ? days[k].inc : 0, has: !!days[k] });
    }
    var rec = series.filter(function (s) { return s.has; });
    return {
      from: from, to: to, span: span, recordDays: keys.length, series: series,
      confirmed: t.conf, unconfirmed: t.unconf, cash: t.cash, cashCount: t.cashN, costs: t.cost, net: t.conf - t.cost,
      avg: t.conf / span,
      best: rec.reduce(function (a, b) { return b.v > a.v ? b : a; }),
      worst: rec.reduce(function (a, b) { return b.v < a.v ? b : a; }),
      steadiness: series.filter(function (s) { return s.v > 0; }).length / span,
      last: head
    };
  }

  // Saved record, with the ring demo laid over it in memory when the page is opened with ?ring=1.
  function source() {
    var rows = readAll(), side = sideMap(), payees = {};
    try { payees = JSON.parse(root.localStorage.getItem('ledger.merchants')) || {}; } catch (e) {}
    var ring = !!(root.location && /[?&]ring=1\b/.test(root.location.search)) && rows.length > 0;
    if (ring) { var r = S.ring(rows, side, payees); rows = r.rows; side = r.side; payees = r.payees; }
    return { rows: rows, side: side, payees: payees, ring: ring };
  }

  function fingerprint(c) { return S.sha256(c.last + c.from + '/' + c.to); }

  var api = { readAll: readAll, source: source, verify: verify, compute: compute, fingerprint: fingerprint, isCash: isCash };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.Statement = api;
})(typeof window !== 'undefined' ? window : globalThis);
