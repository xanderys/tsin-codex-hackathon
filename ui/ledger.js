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

  // Payment proof (decision 39): slip images in IndexedDB by id; a Ledger row opens the detail sheet with the image and its checks.
  function db() { return new Promise(function (ok, no) { var r = indexedDB.open("snap-proof", 1); r.onupgradeneeded = function () { r.result.createObjectStore("img"); }; r.onsuccess = function () { ok(r.result); }; r.onerror = function () { no(r.error); }; }); }
  function proofPut(blob) { var id = "p" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); return db().then(function (d) { return new Promise(function (ok, no) { var t = d.transaction("img", "readwrite"); t.objectStore("img").put(blob, id); t.oncomplete = function () { ok(id); }; t.onerror = function () { no(t.error); }; }); }); }
  function proofGet(id) { return db().then(function (d) { return new Promise(function (ok, no) { var q = d.transaction("img").objectStore("img").get(id); q.onsuccess = function () { q.result ? ok(URL.createObjectURL(q.result)) : no(new Error("missing")); }; q.onerror = function () { no(q.error); }; }); }); }
  var list0 = root.document && document.getElementById("l-list"), sheet = list0 && document.getElementById("sheet");
  if (sheet) list0.addEventListener("click", function (ev) {
    var row = ev.target.closest("[data-entry]"), e = row && all().filter(function (x) { return x.id === row.dataset.entry; })[0]; if (!e) return;
    var m = {}, o = null; try { m = JSON.parse(store.getItem("sales.v1"))[e.id] || {}; o = (JSON.parse(store.getItem("orders")) || []).filter(function (x) { return x.id === m.order; })[0] || null; } catch (x) {}
    var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };
    var p = m.proof || (o && o.kiosk && o.kiosk.imageId ? o.kiosk : null) || (m.imageId ? { imageId: m.imageId } : null), old = document.getElementById("sheet-proof"); if (old) old.remove();
    document.getElementById("sheet-mark").className = "mark"; document.getElementById("sheet-mark").textContent = "";
    document.getElementById("sheet-amt").textContent = "฿" + Number(e.amount).toLocaleString("en-GB", { maximumFractionDigits: 2 });
    document.getElementById("sheet-name").textContent = m.itemName || (e.type === "cost" ? "Cost" : "Income");
    document.getElementById("sheet-when").textContent = new Date(e.time).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
    var rows = [["Status", e.status === "confirmed" ? (m.source === "easyslip" ? "Bank confirmed" : "Bank confirmed") : m.cash ? "Cash" : e.status === "rejected" ? "Rejected" : "Not confirmed"]];
    if (o) rows.push(["Order", "#" + o.n + (o.source === "kiosk" ? ", customer screen" : "")]);
    if (e.ref) rows.push(["Slip ref", e.ref]);
    document.getElementById("sheet-rows").innerHTML = rows.map(function (r) { return "<div><dt>" + esc(r[0]) + "</dt><dd>" + esc(r[1]) + "</dd></div>"; }).join("");
    var shots = [[p && p.imageId, "Payment proof"], [m.productImageId, "What was sold"]].filter(function (x) { return x[0]; });
    if (shots.length) {
      var box = document.createElement("div"); box.id = "sheet-proof"; box.className = "detail-card";
      box.innerHTML = '<div style="display:grid;grid-template-columns:repeat(' + shots.length + ',1fr);gap:10px">' + shots.map(function (x) { return '<figure style="margin:0"><figcaption class="hero-label" style="margin:0 0 8px">' + x[1] + '</figcaption><a target="_blank" rel="noopener" style="display:block"><img alt="' + x[1] + '" style="display:block;width:100%;height:180px;object-fit:contain;border-radius:var(--rs);background:#000"></a></figure>'; }).join("") + "</div>" +
        (p && p.rows && p.rows.length ? '<dl class="detail-rows">' + p.rows.map(function (r) { return "<div><dt>" + esc(r.label) + "</dt><dd>" + (r.state === "pass" ? "Pass" : r.state === "fail" ? "Fail" : "Check") + "</dd></div>"; }).join("") + "</dl>" : "");
      document.querySelector("#sheet .sheet-body").appendChild(box);
      shots.forEach(function (x, i) {
        var fig = box.querySelectorAll("figure")[i], get = root.SlipScanner && SlipScanner.image ? SlipScanner.image(x[0]).then(function (u) { return u || proofGet(x[0]); }, function () { return proofGet(x[0]); }) : proofGet(x[0]);
        get.then(function (u) { fig.querySelector("img").src = u; fig.querySelector("a").href = u; }, function () { fig.remove(); });
      });
    }
    sheet.hidden = false; requestAnimationFrame(function () { sheet.classList.add("in"); });
  });
  if (sheet) document.addEventListener("click", function (ev) { if (ev.target.closest("[data-debt]")) { var b = document.getElementById("sheet-proof"); if (b) b.remove(); } }, true);

  var api = { add: add, all: all, hasRef: hasRef, verify: verify, proofPut: proofPut, proofGet: proofGet, KEY: KEY, _store: store };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.Ledger = api;
})(this);
