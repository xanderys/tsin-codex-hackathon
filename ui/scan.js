// Verify tab (camera or photo scan) and Ledger tab wiring. Fictional data only.
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var baht = function (n) { return "฿" + Number(n).toLocaleString("en-GB", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 }); };
  var hhmm = function (iso) { return new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }); };
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };

  if (confirmSlip.demo) $("demo-badge").hidden = false;

  // Fingerprints: SHA-256 of the photo file against its reference. Only compares with images this shop recorded.
  var FPKEY = "slipprints.v1";
  function prints() { try { return JSON.parse(localStorage.getItem(FPKEY)) || {}; } catch (e) { return {}; } }
  function hashFile(f) {
    return f.arrayBuffer().then(function (b) { return crypto.subtle.digest("SHA-256", b); }).then(function (d) {
      return Array.from(new Uint8Array(d)).map(function (x) { return x.toString(16).padStart(2, "0"); }).join("");
    });
  }

  // Camera
  var stream = null, raf = 0, busy = false;
  var video = $("video"), canvas = document.createElement("canvas"), ctx = canvas.getContext("2d", { willReadFrequently: true });

  function amount() { var v = parseFloat(String($("expect").value).replace(/,/g, "")); return v > 0 ? v : null; }
  function note(t) { $("scan-note").textContent = t || ""; }

  function stop() {
    cancelAnimationFrame(raf);
    if (stream) stream.getTracks().forEach(function (t) { t.stop(); });
    stream = null; video.srcObject = null; $("cam").hidden = true; $("scan-start").textContent = "Scan slip";
  }

  function tick() {
    if (!stream) return;
    if (video.readyState === video.HAVE_ENOUGH_DATA && !busy) {
      var w = video.videoWidth, h = video.videoHeight, k = Math.min(1, 800 / Math.max(w, h));
      canvas.width = Math.round(w * k); canvas.height = Math.round(h * k);
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      var q = jsQR(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height);
      if (q && q.data) { stop(); canvas.toBlob(function (bl) { handle(q.data, null, bl); }, "image/jpeg", 0.9); return; }
    }
    raf = requestAnimationFrame(tick);
  }

  $("scan-start").addEventListener("click", function () {
    if (stream) { stop(); return; }
    if (!amount()) { note("Enter the expected amount first."); $("expect").focus(); return; }
    note("");
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { note("Camera not available. Choose a photo."); return; }
    navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false }).then(function (s) {
      stream = s; video.srcObject = s; video.play(); $("cam").hidden = false; $("scan-start").textContent = "Stop";
      raf = requestAnimationFrame(tick);
    }).catch(function () { note("Camera blocked. Choose a photo."); });
  });

  $("scan-photo").addEventListener("change", function (e) {
    var f = e.target.files[0]; e.target.value = "";
    if (!f) return;
    if (!amount()) { note("Enter the expected amount first."); $("expect").focus(); return; }
    note("");
    var img = new Image(), url = URL.createObjectURL(f);
    img.onload = function () {
      var k = Math.min(1, 1600 / Math.max(img.width, img.height));
      canvas.width = Math.round(img.width * k); canvas.height = Math.round(img.height * k);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height); URL.revokeObjectURL(url);
      var q = jsQR(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height);
      hashFile(f).catch(function () { return null; }).then(function (fp) { handle(q && q.data ? q.data : "", fp, f); });
    };
    img.onerror = function () { URL.revokeObjectURL(url); note("Could not read that photo."); };
    img.src = url;
  });

  // When the slip was paid and who sent it, kept for the consistency checks. The demo bank holds both for its own slips.
  function recent(hm) {
    var d = new Date(), p = hm.split(":"); d.setHours(+p[0], +p[1], 0, 0);
    if (d > Date.now()) d = new Date(d.getTime() - 864e5);
    return d.toISOString();
  }
  function slipTime(date, time) {
    if (!/^\d{1,2}:\d{2}$/.test(time || "")) return null;
    if (!date) return recent(time);
    var d = new Date(date + "T" + (time.length < 5 ? "0" : "") + time + ":00");
    return !isNaN(d) && d <= Date.now() && Date.now() - d < 3 * 864e5 ? d.toISOString() : null;
  }
  function demoFacts(r) {
    if (!confirmSlip.demo) return Promise.resolve({});
    return fetch("demo-bank.json", { cache: "no-store" }).then(function (x) { return x.json(); }).then(function (list) {
      return list.filter(function (x) { return x.bank === r.bank && x.ref === r.ref; })[0] || {};
    }).catch(function () { return {}; });
  }

  // Decide and record
  function handle(text, fp, file, sale) {
    busy = true;
    var amt = sale ? sale.amount : amount(), r = Slip.parse(text), meta = {}, rec = function (status) {
      if (fp && r.ref && status !== "rejected") { var m = prints(); if (!m[r.ref]) { m[r.ref] = fp; localStorage.setItem(FPKEY, JSON.stringify(m)); } }
      return Ledger.add({ type: "income", amount: amt, bank: r.bank || null, ref: r.ref || null, status: status, time: meta.time }).then(function (entry) {
        if (sale) Sales.put(entry.id, { itemName: sale.itemName, qty: sale.qty, mismatch: sale.mismatch, paidAt: sale.paidAt, stale: sale.stale, receiver: sale.receiver, senderName: sale.sender, menuPrice: sale.menuPrice });
        else if (meta.sender) Sales.put(entry.id, { senderName: meta.sender });
        renderLedger();
      });
    };
    var bad = function (sub) { return rec("rejected").then(function () { result("bad", "Do not hand over goods", sub); }); };
    if (!r.slip) return bad("Not a slip QR");
    if (!r.crcPass) return bad("Checksum fails");
    if (!r.ok) return bad(r.errors.join(". "));
    var used = Ledger.hasRef(r.ref), seen = prints()[r.ref];
    if (fp && seen && seen !== fp) return bad("Same payment reference, different image. This slip has been edited.");
    if (used) return bad("Already used at " + hhmm(used.time));
    confirmSlip({ bank: r.bank, ref: r.ref, amount: amt }).then(function (b) {
      if (b.confirmed) return demoFacts(r).then(function (f) { return { status: "confirmed", kind: "good", title: "Bank confirmed", sub: baht(amt), bank: b.amount, sender: f.sender, time: f.time ? recent(f.time) : null }; });
      if (b.reason === "amount") return { status: "rejected", kind: "bad", title: "Do not hand over goods", sub: "Bank shows " + baht(b.amount) + ", expected " + baht(amt), bank: b.amount };
      return { status: "unconfirmed", kind: "warn", title: "Slip reads correctly. Not confirmed by the bank", sub: baht(amt) };
    }).catch(function () {
      return { status: "unconfirmed", kind: "warn", title: "Slip reads correctly. Not confirmed by the bank", sub: "Bank lookup unavailable" };
    }).then(function (o) {
      if (!file) return o;
      var look = sale ? Promise.resolve({ read: sale.slip, amountMatches: true }) : Vision.checkSlip(file, amt);
      return look.then(function (v) {
        var p = v.read && v.read.amount != null ? Number(v.read.amount) : null, x = v.read || {};
        var parts = [p != null ? baht(p) : null, x.date, x.senderName, x.bankName].filter(Boolean);
        o.extra = parts.join(" / ");
        if (x.senderName) o.sender = x.senderName;
        o.time = slipTime(x.date, x.time) || o.time;
        if (p != null && o.kind !== "bad") {
          var bk = o.bank != null ? o.bank : null;
          if (bk != null && Math.abs(p - bk) > 0.004) { o.status = "rejected"; o.kind = "bad"; o.title = "Do not hand over goods"; o.sub = "Slip says " + baht(p) + ". Bank says " + baht(bk) + "."; }
          else if (!v.amountMatches) { o.status = "rejected"; o.kind = "bad"; o.title = "Do not hand over goods"; o.sub = "Slip says " + baht(p) + ". You expected " + baht(amt) + "."; }
        }
        return o;
      }).catch(function () { o.extra = "Could not read the slip image"; return o; });
    }).then(function (o) {
      if (sale) {
        o.extra = [sale.itemName ? sale.itemName + (sale.qty > 1 ? " x" + sale.qty : "") : "No item named", sale.stale ? "Slip is from " + sale.paidAt : "Paid at " + sale.paidAt, sale.receiver].filter(Boolean).join(" / ");
        if (sale.mismatch && o.kind !== "bad") { o.kind = "warn"; o.title = "Price does not match the menu"; o.sub = sale.why; }
      }
      meta.time = o.time || undefined; meta.sender = o.sender || null;
      return rec(o.status).then(function () { result(o.kind, o.title, o.sub, o.extra); });
    });
  }

  // Snap a sale: one photo, QR decode, AI read of slip and item, plain-code checks, owner confirms.
  var pending = null;
  function snote(t) { $("sale-note").textContent = t || ""; }
  function check(p) {
    var s = p.read.slip, amtv = s.amount != null ? Number(s.amount) : null, name = $("sale-item").value, price = name ? Menu.price(name) : null;
    var qty = 1, mismatch = false, why = "";
    if (!name) { mismatch = true; why = "No item chosen"; }
    else if (price == null || !(amtv > 0)) { mismatch = true; why = "Cannot check the price"; }
    else {
      var q = amtv / price;
      if (q >= 1 && Math.abs(q - Math.round(q)) < 1e-9) qty = Math.round(q);
      else { mismatch = true; why = "Slip " + baht(amtv) + ", menu " + baht(price); }
    }
    var d = s.time ? new Date((s.date || new Date().toLocaleDateString("sv-SE")) + "T" + s.time + ":00") : null;
    var okd = d && !isNaN(d), stale = !okd || Math.abs(Date.now() - d) > 10 * 60000;
    var paidAt = okd ? s.time : "unknown";
    return { amount: amtv, slip: s, itemName: name || null, qty: qty, mismatch: mismatch, why: why, paidAt: paidAt, stale: stale, receiver: s.receiverName || null, sender: s.senderName || null, menuPrice: price };
  }
  function drawReview() {
    var c = check(pending), tag = function (cls, t) { return '<span class="tag ' + cls + '">' + esc(t) + "</span>"; };
    var rows = [
      ["Amount", baht(c.amount)],
      ["Price", c.mismatch ? tag("over", c.why) : tag("later pos", c.qty > 1 ? "Quantity " + c.qty : "Matches menu")],
      [c.stale ? "Slip is from" : "Paid at", c.stale ? tag("large", c.paidAt) : esc(c.paidAt)],
      ["Receiver", esc(c.receiver || "Not read")]
    ];
    $("sale-rows").innerHTML = rows.map(function (r) { return "<div><dt>" + r[0] + "</dt><dd>" + r[1] + "</dd></div>"; }).join("");
    return c;
  }
  $("sale-start").addEventListener("click", function () { $("sale-photo").click(); });
  $("sale-cancel").addEventListener("click", function () { pending = null; $("sale-review").hidden = true; });
  $("sale-item").addEventListener("change", function () { if (pending) drawReview(); });
  $("sale-photo").addEventListener("change", function (e) {
    var f = e.target.files[0]; e.target.value = ""; if (!f) return;
    snote("Reading..."); $("sale-review").hidden = true;
    var img = new Image(), url = URL.createObjectURL(f);
    img.onload = function () {
      var k = Math.min(1, 1600 / Math.max(img.width, img.height));
      canvas.width = Math.round(img.width * k); canvas.height = Math.round(img.height * k);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height); URL.revokeObjectURL(url);
      var q = jsQR(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height);
      Promise.all([hashFile(f).catch(function () { return null; }), Vision.read("sale", f, { menu: Menu.names() })]).then(function (a) {
        var read = a[1];
        if (!read.slip || read.slip.amount == null) { snote("Could not read the amount. Use Check a slip only."); return; }
        pending = { text: q && q.data ? q.data : "", fp: a[0], file: f, read: read };
        $("sale-item").innerHTML = '<option value="">Not on the menu</option>' + Menu.names().map(function (n) { return '<option value="' + esc(n) + '">' + esc(n) + "</option>"; }).join("");
        $("sale-item").value = read.item && read.item.name || "";
        drawReview(); snote(""); $("sale-review").hidden = false;
      }).catch(function (x) { snote(x.message); });
    };
    img.onerror = function () { URL.revokeObjectURL(url); snote("Could not read that photo."); };
    img.src = url;
  });
  $("sale-save").addEventListener("click", function () {
    if (!pending) return;
    var c = check(pending), p = pending; pending = null; $("sale-review").hidden = true;
    handle(p.text, p.fp, p.file, c);
  });

  var STYLE = {
    bad: "background:var(--bad);color:#fff", good: "background:var(--good);color:#000", warn: "background:#ffc233;color:#000"
  };
  function result(kind, title, sub, extra) {
    var el = document.createElement("div");
    el.className = "sheet"; el.setAttribute("role", "alertdialog");
    el.style.cssText = STYLE[kind] + ";flex-direction:column;align-items:stretch;justify-content:center;padding:24px;text-align:center";
    el.innerHTML = '<h1 style="font-size:34px;line-height:1.1;margin:0 0 12px">' + esc(title) + '</h1><p style="font-size:20px;margin:0 0 28px">' + esc(sub) + '</p>' +
      (extra ? '<p class="bar-note" style="margin:-16px 0 28px;color:inherit">' + esc(extra) + '</p>' : "") +
      '<button class="primary" type="button" style="background:#000;color:#fff">Next</button>' +
      (confirmSlip.demo ? '<p class="bar-note" style="margin-top:16px;color:inherit">demo bank</p>' : "");
    el.querySelector("button").addEventListener("click", function () { el.remove(); busy = false; $("expect").value = ""; });
    document.body.appendChild(el);
  }

  // Ledger
  var STATUS = { confirmed: ["Bank confirmed", "tag later pos"], unconfirmed: ["Not confirmed", "tag large"], rejected: ["Rejected", "tag over"], manual: ["Manual", "tag later"] };

  function renderLedger() {
    var list = Ledger.all(), today = new Date().toDateString();
    var counts = function (e) { var m = Sales.get(e.id); return e.status !== "rejected" && !(m && m.removed); };
    var td = list.filter(function (e) { return new Date(e.time).toDateString() === today && counts(e); });
    var sum = function (a) { return a.reduce(function (s, e) { return s + e.amount; }, 0); };
    var inc = sum(td.filter(function (e) { return e.type === "income" && e.status === "confirmed"; }));
    var unc = sum(td.filter(function (e) { return e.type === "income" && e.status === "unconfirmed"; }));
    var out = td.filter(function (e) { return e.type === "cost"; }).reduce(function (s, e) { return s + e.amount; }, 0);
    $("l-net").textContent = baht(inc - out); $("l-net").className = "headline " + (inc - out < 0 ? "bad" : "");
    $("l-in").textContent = baht(inc) + " confirmed" + (unc ? ", " + baht(unc) + " not confirmed" : ""); $("l-out").textContent = baht(out) + " costs";
    if (!$("close-day").hidden) renderClose();
    if (!list.length) { $("l-list").innerHTML = '<p class="empty">No payments checked yet</p>'; return; }
    var days = {}, order = [];
    list.slice().reverse().forEach(function (e) {
      var d = new Date(e.time).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
      if (!days[d]) { days[d] = []; order.push(d); }
      days[d].push(e);
    });
    $("l-list").innerHTML = order.map(function (d) {
      return '<div class="day"><span>' + d + '</span></div><div class="group glass">' + days[d].map(function (e) {
        var s = STATUS[e.status] || STATUS.manual, cost = e.type === "cost";
        var sm = Sales.get(e.id) || {}, what = sm.itemName ? sm.itemName + (sm.qty > 1 ? " x" + sm.qty : "") : (e.bank && Slip.BANKS[e.bank]) || (cost ? "Cost" : "Income");
        return '<div class="item"><div class="row"><span class="mark">' + (cost ? "C" : "I") + '</span><div class="m">' + hhmm(e.time) + '<small>' +
          esc(what) + '<span class="' + s[1] + '">' + (sm.removed ? "Removed" : s[0]) + '</span></small></div><div class="a">' + (cost ? "-" : "") + baht(e.amount) + '</div></div></div>';
      }).join("") + "</div>";
    }).join("");
  }

  // Close day: totals for today and only the exceptions. Remove sets a flag in the side map, the hash chain is never touched.
  function renderClose() {
    var today = new Date().toDateString(), box = $("close-day");
    var td = Ledger.all().filter(function (e) { return new Date(e.time).toDateString() === today; });
    var meta = function (e) { return Sales.get(e.id) || {}; };
    var live = td.filter(function (e) { return e.status !== "rejected" && !meta(e).removed; });
    var sales = live.filter(function (e) { return e.type === "income"; });
    var sum = function (a) { return a.reduce(function (s, e) { return s + e.amount; }, 0); };
    var inc = sum(sales.filter(function (e) { return e.status === "confirmed"; })), unc = sum(sales.filter(function (e) { return e.status === "unconfirmed"; }));
    var out = sum(live.filter(function (e) { return e.type === "cost"; }));
    var tally = {};
    sales.forEach(function (e) { var m = meta(e); if (m.itemName) tally[m.itemName] = (tally[m.itemName] || 0) + (m.qty || 1); });
    var top = Object.keys(tally).sort(function (a, b) { return tally[b] - tally[a]; }).slice(0, 3);
    var ex = td.filter(function (e) {
      var m = meta(e); if (e.type !== "income" || m.reviewed || m.removed) return false;
      return e.status === "rejected" || e.status === "unconfirmed" || m.mismatch;
    });
    var why = function (e) { return e.status === "rejected" ? "Rejected" : e.status === "unconfirmed" ? "Not confirmed" : "Price mismatch"; };
    var rows = [["Sales", String(sales.length)], ["Income confirmed", baht(inc)], ["Income not confirmed", baht(unc)], ["Costs", baht(out)], ["Net", baht(inc - out)], ["Top items", top.length ? top.map(function (n) { return esc(n) + " " + tally[n]; }).join(", ") : "None"]];
    box.innerHTML = '<div class="panel-head"><h2>Today</h2></div><dl class="detail-rows">' + rows.map(function (r) { return "<div><dt>" + r[0] + "</dt><dd>" + r[1] + "</dd></div>"; }).join("") + "</dl>" +
      '<div class="panel-head" style="margin-top:16px"><h2>Exceptions</h2><span>' + ex.length + "</span></div>" +
      (ex.length ? '<div class="group glass">' + ex.map(function (e) {
        var m = meta(e);
        return '<div class="item"><div class="row"><div class="m">' + baht(e.amount) + " " + esc(m.itemName || "") + "<small>" + hhmm(e.time) + '<span class="tag over">' + why(e) + '</span></small></div>' +
          '<div class="a"><button class="pill-act" data-keep="' + e.id + '" type="button">Keep</button> <button class="pill-act" data-drop="' + e.id + '" type="button">Remove</button></div></div></div>';
      }).join("") + "</div>" : '<p class="empty">None</p>');
  }
  $("l-close").addEventListener("click", function () { var b = $("close-day"); b.hidden = !b.hidden; if (!b.hidden) renderClose(); });
  $("close-day").addEventListener("click", function (e) {
    var k = e.target.getAttribute("data-keep"), d = e.target.getAttribute("data-drop");
    if (k) Sales.put(k, { reviewed: true }); else if (d) Sales.put(d, { removed: true }); else return;
    renderLedger();
  });

  $("l-check").addEventListener("click", function () {
    Ledger.verify().then(function (v) {
      var n = $("l-result");
      n.className = "bar-note " + (v.ok ? "pos" : "bad");
      n.textContent = v.ok ? "Record intact (" + v.count + " entries)" : "Record broken at entry " + (v.index + 1);
    });
  });

  window.addEventListener("hashchange", function () { if (location.hash !== "#verify") stop(); if (location.hash === "#ledger") renderLedger(); });
  renderLedger();
})();
