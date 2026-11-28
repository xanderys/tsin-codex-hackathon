// Ledger transaction detail: a row opens the sheet with what the slip said, each check and the photos. Fields not held are not shown.
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var list = $("l-list"), sheet = $("sheet"); if (!list || !sheet) return;
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };
  var baht = function (n) { n = Math.round(Number(n) * 100) / 100; return "฿" + n.toLocaleString("en-GB", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 }); };
  var G = function (n, z) { return window.Glyph ? Glyph.svg(n, z || 20) : ""; };
  var load = function (k, d) { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } };
  var has = function (v) { return v != null && v !== "" && v !== "unknown"; };

  var css = document.createElement("style");
  css.textContent = ".tx-sec{margin-top:14px}.tx-h{display:flex;align-items:center;gap:8px;font-size:15px;font-weight:700;color:var(--mute);margin:0 0 8px}" +
    ".tx-h .glyph{width:18px;height:18px}.tx-sec .detail-rows dd{text-align:right;overflow-wrap:anywhere}.tx-pass{color:var(--good)}.tx-fail{color:var(--bad)}.tx-warn{color:#ffc233}" +
    ".tx-shots{display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:10px}.tx-shot{display:flex;flex-direction:column;gap:6px;padding:0;border:0;background:none;color:var(--ink);font:inherit;font-size:14px;text-align:left}" +
    ".tx-shot img{width:100%;height:150px;object-fit:cover;border-radius:var(--rs);background:#000}" +
    ".tx-full{position:fixed;inset:0;z-index:60;background:#000;display:flex;align-items:center;justify-content:center}.tx-full img{max-width:100%;max-height:100%;object-fit:contain}" +
    ".tx-full .icon-btn{position:absolute;top:calc(12px + env(safe-area-inset-top));right:12px;display:inline-flex}";
  document.head.appendChild(css);

  function rows(l) { return '<div class="detail-card"><dl class="detail-rows">' + l.map(function (r) { return "<div><dt>" + esc(r[0]) + "</dt><dd" + (r[2] ? ' class="' + r[2] + '"' : "") + ">" + esc(r[1]) + "</dd></div>"; }).join("") + "</dl></div>"; }
  function section(title, glyph, body) { return body ? '<div class="tx-sec"><p class="tx-h">' + G(glyph, 18) + title + "</p>" + body + "</div>" : ""; }
  function itemsOf(m) { return m.items && m.items.length ? m.items.map(function (i) { return (i.qty > 1 ? i.qty + " x " : "") + i.name; }) : m.itemName ? [(m.qty > 1 ? m.qty + " x " : "") + m.itemName] : []; }
  function stateOf(x) { return x.state === "pass" ? ["Pass", "tx-pass"] : x.state === "fail" ? ["Fail", "tx-fail"] : x.state === "warn" ? ["Check", "tx-warn"] : [x.text || "Not checked", ""]; }
  function image(id) {
    var own = function () { return window.Ledger && Ledger.proofGet ? Ledger.proofGet(id) : Promise.reject(new Error("none")); };
    return window.SlipScanner && SlipScanner.image ? SlipScanner.image(id).then(function (u) { return u || own(); }, own) : own();
  }

  function open(e) {
    var m = load("sales.v1", {})[e.id] || {}, o = m.order ? load("orders", []).filter(function (x) { return x.id === m.order; })[0] || null : null;
    var cost = e.type === "cost", cash = !!m.cash, sl = m.slip || {};
    var verdict = cost ? "Cost" : cash ? "Cash" : m.removed ? "Removed" : e.status === "confirmed" ? "Bank confirmed" : e.status === "rejected" ? "Rejected" : "Not confirmed";
    var tag = cost || cash || m.removed ? "tag later" : e.status === "confirmed" ? "tag later pos" : e.status === "rejected" ? "tag over" : "tag large";
    $("sheet-mark").className = "mark"; $("sheet-mark").setAttribute("data-glyph", cost ? "cost" : cash ? "cash" : "qr"); $("sheet-mark").textContent = "";
    $("sheet-amt").textContent = (cost ? "-" : "") + baht(e.amount);
    $("sheet-name").innerHTML = '<span class="' + tag + '">' + verdict + "</span>";
    $("sheet-when").textContent = new Date(e.time).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
    var items = itemsOf(m), html = "", top = [];
    if (cost) {
      var who = load("ledger.merchants", {})[e.id];
      if (has(who)) top.push(["Paid to", who]);
    } else if (cash) {
      items.forEach(function (t, i) { top.push([i ? "" : "Items", t]); });
      top.push(["Paid by", "Cash, entered by the vendor"]);
      if (m.tendered > 0) top.push(["Cash given", baht(m.tendered)]);
      if (m.change > 0) top.push(["Change", baht(m.change)]);
    } else {
      var bank = sl.senderBank || (e.bank && window.Slip && Slip.BANKS[e.bank]) || null;
      var d = has(sl.date) ? new Date(sl.date) : null, when = [d && !isNaN(d) ? d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : sl.date, sl.time].filter(has).join(", ");
      var slip = [["Sender", sl.senderName || m.senderName], ["Sender bank", bank], ["Receiver", sl.receiverName || m.receiver], ["Amount on slip", sl.amount != null ? baht(sl.amount) : null],
        ["Date and time", when || (has(m.paidAt) ? m.paidAt : null)], ["Reference", sl.ref || e.ref], ["Order", o ? "#" + o.n + (o.source === "kiosk" ? ", customer screen" : "") : null]].filter(function (r) { return has(r[1]); });
      items.forEach(function (t, i) { slip.push([i ? "" : "Items", t]); });
      html += section("From the slip", "slips", slip.length ? rows(slip) : "");
      var checks = (m.checks || (m.proof && m.proof.rows) || (o && o.kiosk && o.kiosk.rows) || []).map(function (x) { var s = stateOf(x); return [x.label, s[0], s[1]]; });
      if (m.forensics && m.forensics.flags) m.forensics.flags.forEach(function (f) { checks.push(["Look check: " + (f.label || f.reason || f.name || f), "Check", "tx-warn"]); });
      html += section("Checks", "shield", checks.length ? rows(checks) : "");
    }
    if (top.length) html = rows(top) + html;
    var slipId = !cost && !cash ? m.imageId || (m.proof && m.proof.imageId) || (o && o.kiosk && o.kiosk.imageId) : null;
    var shots = [[slipId, "Payment slip"], [m.productImageId, m.productName || "What was sold"]].filter(function (x) { return x[0]; });
    html += section("Attachments", "photo", shots.length ? '<div class="tx-shots">' + shots.map(function (x, i) {
      return '<button class="tx-shot" type="button" data-shot="' + i + '" hidden><img alt="' + esc(x[1]) + '"><span>' + esc(x[1]) + "</span></button>";
    }).join("") + "</div>" : "");
    $("sheet-rows").parentNode.hidden = true;
    var box = $("tx-body"); if (!box) { box = document.createElement("div"); box.id = "tx-body"; $("sheet-rows").parentNode.insertAdjacentElement("afterend", box); }
    box.innerHTML = html;
    shots.forEach(function (x, i) {
      var b = box.querySelector('[data-shot="' + i + '"]');
      image(x[0]).then(function (u) { if (!u) return; b.querySelector("img").src = u; b.dataset.url = u; b.hidden = false; }, function () {});
    });
    sheet.hidden = false; requestAnimationFrame(function () { sheet.classList.add("in"); });
  }

  // Full size, with a close button.
  var full = document.createElement("div"); full.className = "tx-full"; full.hidden = true; full.setAttribute("role", "dialog");
  full.innerHTML = '<img alt=""><button class="icon-btn" type="button" aria-label="Close" data-glyph="close"></button>';
  document.body.appendChild(full);
  full.addEventListener("click", function (ev) { if (ev.target.closest("button") || ev.target === full) full.hidden = true; });
  document.addEventListener("keydown", function (ev) { if (ev.key === "Escape" && !full.hidden) { full.hidden = true; ev.stopImmediatePropagation(); } }, true);

  sheet.addEventListener("click", function (ev) {
    var b = ev.target.closest("[data-shot]"); if (!b || !b.dataset.url) return;
    full.querySelector("img").src = b.dataset.url; full.querySelector("img").alt = b.querySelector("span").textContent; full.hidden = false;
  });
  list.addEventListener("click", function (ev) {
    var row = ev.target.closest("[data-entry]"), e = row && Ledger.all().filter(function (x) { return x.id === row.dataset.entry; })[0];
    if (e) open(e);
  });
  list.addEventListener("keydown", function (ev) { if (ev.key === "Enter" && ev.target.dataset && ev.target.dataset.entry) ev.target.click(); });
  // The debts sheet shares #sheet: give it back its own rows.
  document.addEventListener("click", function (ev) { if (ev.target.closest("[data-debt]")) { var b = $("tx-body"); if (b) b.innerHTML = ""; $("sheet-rows").parentNode.hidden = false; $("sheet-mark").removeAttribute("data-glyph"); } }, true);
})();
