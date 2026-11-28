// Standing ledger in localStorage, hash-chained with SHA-256. Browser (window.Ledger) and node (require).
(function (root) {
  var KEY = "ledger.v1", GENESIS = "0", mem = {};
  var store = root.localStorage || { getItem: function (k) { return k in mem ? mem[k] : null; }, setItem: function (k, v) { mem[k] = v; } };
  var subtle = (root.crypto || require("crypto").webcrypto).subtle;

  function all() { try { return JSON.parse(store.getItem(KEY)) || []; } catch (e) { return []; } }
  function fields(e) { return JSON.stringify([e.id, e.time, e.type, e.amount, e.bank, e.ref, e.status]); }
  function sha(s) {
    return subtle.digest("SHA-256", new TextEncoder().encode(s)).then(function (b) {
      return Array.from(new Uint8Array(b)).map(function (x) { return x.toString(16).padStart(2, "0"); }).join("");
    });
  }

  var queue = Promise.resolve();
  // e: { type: 'income'|'cost', amount, bank?, ref?, status, time? }. Status: confirmed, unconfirmed, rejected, manual.
  function add(e) {
    var run = queue.then(function () {
      var list = all(), prev = list.length ? list[list.length - 1].hash : GENESIS;
      var entry = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 8), time: e.time || new Date().toISOString(), type: e.type, amount: e.amount, bank: e.bank || null, ref: e.ref || null, status: e.status, prevHash: prev };
      return sha(prev + fields(entry)).then(function (h) { entry.hash = h; list.push(entry); store.setItem(KEY, JSON.stringify(list)); return entry; });
    });
    queue = run.catch(function () {});
    return run;
  }

  // The entry that already used this reference. Rejected entries do not count.
  function hasRef(ref) { return all().filter(function (e) { return e.ref && e.ref === ref && e.status !== "rejected"; })[0] || null; }

  // Resolves { ok: true, count } or { ok: false, index, id } for the first broken entry.
  function verify() {
    var list = all(), prev = GENESIS;
    function step(i) {
      if (i >= list.length) return Promise.resolve({ ok: true, count: list.length });
      var e = list[i];
      if (e.prevHash !== prev) return Promise.resolve({ ok: false, index: i, id: e.id });
      return sha(prev + fields(e)).then(function (h) {
        if (h !== e.hash) return { ok: false, index: i, id: e.id };
        prev = e.hash; return step(i + 1);
      });
    }
    return step(0);
  }

  var api = { add: add, all: all, hasRef: hasRef, verify: verify, KEY: KEY, _store: store };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.Ledger = api;
})(this);
