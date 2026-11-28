// Standing ledger in localStorage, hash-chained with SHA-256. Browser (window.Ledger) and node (require).
(function (root) {
  var KEY = "ledger.v1", GENESIS = "0", mem = {};
  var store = root.localStorage || { getItem: function (k) { return k in mem ? mem[k] : null; }, setItem: function (k, v) { mem[k] = v; } };
  var subtle = (root.crypto || require("crypto").webcrypto).subtle;

  function raw() { try { return JSON.parse(store.getItem(KEY)) || []; } catch (e) { return []; } }
  // Entries stored by earlier versions as cash are left out of every list and total. The chain check reads raw().
  function all() {
    var side = {}; try { side = JSON.parse(store.getItem("sales.v1")) || {}; } catch (e) {}
    return raw().filter(function (e) { return e.type !== "income" || !(e.status === "manual" || (side[e.id] && side[e.id].cash)); });
  }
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
      var list = raw(), prev = list.length ? list[list.length - 1].hash : GENESIS;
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
    var list = raw(), prev = GENESIS;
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

  // Payment proof (decision 39): slip images in IndexedDB by id. txdetail.js shows them in the Ledger detail sheet.
  function db() { return new Promise(function (ok, no) { var r = indexedDB.open("snap-proof", 1); r.onupgradeneeded = function () { r.result.createObjectStore("img"); }; r.onsuccess = function () { ok(r.result); }; r.onerror = function () { no(r.error); }; }); }
  function proofPut(blob) { var id = "p" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); return db().then(function (d) { return new Promise(function (ok, no) { var t = d.transaction("img", "readwrite"); t.objectStore("img").put(blob, id); t.oncomplete = function () { ok(id); }; t.onerror = function () { no(t.error); }; }); }); }
  function proofGet(id) { return db().then(function (d) { return new Promise(function (ok, no) { var q = d.transaction("img").objectStore("img").get(id); q.onsuccess = function () { q.result ? ok(URL.createObjectURL(q.result)) : no(new Error("missing")); }; q.onerror = function () { no(q.error); }; }); }); }

  var api = { add: add, all: all, hasRef: hasRef, verify: verify, proofPut: proofPut, proofGet: proofGet, KEY: KEY, _store: store };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.Ledger = api;
})(this);
