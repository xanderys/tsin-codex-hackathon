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

  // Decide and record
  function handle(text, fp, file) {
    busy = true;
    var amt = amount(), r = Slip.parse(text), rec = function (status) {
      if (fp && r.ref && status !== "rejected") { var m = prints(); if (!m[r.ref]) { m[r.ref] = fp; localStorage.setItem(FPKEY, JSON.stringify(m)); } }
      return Ledger.add({ type: "income", amount: amt, bank: r.bank || null, ref: r.ref || null, status: status }).then(renderLedger);
    };
    var bad = function (sub) { return rec("rejected").then(function () { result("bad", "Do not hand over goods", sub); }); };
    if (!r.slip) return bad("Not a slip QR");
    if (!r.crcPass) return bad("Checksum fails");
    if (!r.ok) return bad(r.errors.join(". "));
    var used = Ledger.hasRef(r.ref), seen = prints()[r.ref];
    if (fp && seen && seen !== fp) return bad("Same payment reference, different image. This slip has been edited.");
    if (used) return bad("Already used at " + hhmm(used.time));
    confirmSlip({ bank: r.bank, ref: r.ref, amount: amt }).then(function (b) {
      if (b.confirmed) return { status: "confirmed", kind: "good", title: "Bank confirmed", sub: baht(amt), bank: b.amount };
      if (b.reason === "amount") return { status: "rejected", kind: "bad", title: "Do not hand over goods", sub: "Bank shows " + baht(b.amount) + ", expected " + baht(amt), bank: b.amount };
      return { status: "unconfirmed", kind: "warn", title: "Slip reads correctly. Not confirmed by the bank", sub: baht(amt) };
    }).catch(function () {
      return { status: "unconfirmed", kind: "warn", title: "Slip reads correctly. Not confirmed by the bank", sub: "Bank lookup unavailable" };
    }).then(function (o) {
      if (!file) return o;
      return Vision.checkSlip(file, amt).then(function (v) {
        var p = v.read && v.read.amount != null ? Number(v.read.amount) : null, x = v.read || {};
        var parts = [p != null ? baht(p) : null, x.date, x.senderName, x.bankName].filter(Boolean);
        o.extra = parts.join(" / ");
        if (p != null && o.kind !== "bad") {
          var bk = o.bank != null ? o.bank : null;
          if (bk != null && Math.abs(p - bk) > 0.004) { o.status = "rejected"; o.kind = "bad"; o.title = "Do not hand over goods"; o.sub = "Slip says " + baht(p) + ". Bank says " + baht(bk) + "."; }
          else if (!v.amountMatches) { o.status = "rejected"; o.kind = "bad"; o.title = "Do not hand over goods"; o.sub = "Slip says " + baht(p) + ". You expected " + baht(amt) + "."; }
        }
        return o;
      }).catch(function () { o.extra = "Could not read the slip image"; return o; });
    }).then(function (o) {
      return rec(o.status).then(function () { result(o.kind, o.title, o.sub, o.extra); });
    });
  }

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
    var counts = function (e) { return e.status !== "rejected"; };
    var td = list.filter(function (e) { return new Date(e.time).toDateString() === today && counts(e); });
    var sum = function (a) { return a.reduce(function (s, e) { return s + e.amount; }, 0); };
    var inc = sum(td.filter(function (e) { return e.type === "income" && e.status === "confirmed"; }));
    var unc = sum(td.filter(function (e) { return e.type === "income" && e.status === "unconfirmed"; }));
    var out = td.filter(function (e) { return e.type === "cost"; }).reduce(function (s, e) { return s + e.amount; }, 0);
    $("l-net").textContent = baht(inc - out); $("l-net").className = "headline " + (inc - out < 0 ? "bad" : "");
    $("l-in").textContent = baht(inc) + " confirmed" + (unc ? ", " + baht(unc) + " not confirmed" : ""); $("l-out").textContent = baht(out) + " costs";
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
        return '<div class="item"><div class="row"><span class="mark">' + (cost ? "C" : "I") + '</span><div class="m">' + hhmm(e.time) + '<small>' +
          esc((e.bank && Slip.BANKS[e.bank]) || (cost ? "Cost" : "Income")) + '<span class="' + s[1] + '">' + s[0] + '</span></small></div><div class="a">' + (cost ? "-" : "") + baht(e.amount) + '</div></div></div>';
      }).join("") + "</div>";
    }).join("");
  }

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
