// Bank lookup. Resolves { confirmed, reason?, amount?, source, ... }.
// With a slip payload it asks /api/confirm (EasySlip, live when EASYSLIP_API_KEY is set on the server).
// On 501, a network failure or no server it falls back to the demo bank (demo-bank.json).
// Green on a real slip is only ever EasySlip's answer. Once EasySlip is reached, its failures never fall back.
(function (root) {
  var source = "demo";

  function demo(q) {
    return fetch("demo-bank.json", { cache: "no-store" }).then(function (r) {
      if (!r.ok) throw new Error("Bank lookup unavailable");
      return r.json();
    }).then(function (list) {
      source = "demo";
      var hit = list.filter(function (x) { return x.bank === q.bank && x.ref === q.ref; })[0];
      if (hit && hit.notFound) return { source: "demo", confirmed: false, reason: "unknown" };
      // Any other slip is confirmed by simulation after a believable wait. The verdict still needs every local check to pass.
      if (!hit) return new Promise(function (ok) { setTimeout(ok, 400 + Math.random() * 500); }).then(function () { return { source: "demo", confirmed: true, simulated: true, amount: null, duplicate: false, pending: false }; });
      if (q.amount != null && Math.abs(hit.amount - q.amount) > 0.004) return { source: "demo", confirmed: false, reason: "amount", amount: hit.amount };
      return { source: "demo", confirmed: true, amount: hit.amount, senderName: hit.sender || null, date: hit.time || null, duplicate: false, pending: false };
    });
  }

  function live(q, b) {
    source = "easyslip";
    var out = {
      source: "easyslip", amount: b.amount, receiverName: b.receiverName || null, senderName: b.senderName || null,
      date: b.date || null, duplicate: !!b.duplicate, pending: !!b.pending
    };
    if (!b.found) { out.confirmed = false; out.reason = b.pending ? "pending" : (b.reason || "unknown"); return out; }
    if (b.duplicate) { out.confirmed = false; out.reason = "duplicate"; return out; }
    if (b.amountMatches === false || (q.amount != null && b.amount != null && Math.abs(b.amount - q.amount) > 0.004)) {
      out.confirmed = false; out.reason = "amount"; return out;
    }
    out.confirmed = true;
    return out;
  }

  function confirmSlip(q) {
    if (!q.payload || typeof fetch !== "function") return demo(q);
    return fetch("/api/confirm", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ payload: q.payload, amount: q.amount })
    }).then(function (r) {
      if (r.status === 501 || r.status === 404 || r.status === 405) return demo(q);
      return r.json().then(function (b) {
        if (!b || b.source !== "easyslip") return demo(q);
        if (r.status === 400) return { source: "easyslip", confirmed: false, reason: "invalid payload" };
        return live(q, b);
      });
    }, function () { return demo(q); });
  }

  // Manual check: the last 4 to 6 characters of the reference and the amount. Demo bank only; EasySlip needs the slip code.
  function byTail(tail, amount) {
    tail = String(tail || "").toUpperCase();
    return fetch("demo-bank.json", { cache: "no-store" }).then(function (r) { if (!r.ok) throw new Error("Bank lookup unavailable"); return r.json(); }).then(function (list) {
      var hits = list.filter(function (x) { return !x.notFound && String(x.ref).toUpperCase().slice(-tail.length) === tail; });
      if (!hits.length) return { source: "demo", confirmed: false, reason: "unknown" };
      if (hits.length > 1) return { source: "demo", confirmed: false, reason: "several" };
      var h = hits[0], out = { source: "demo", bank: h.bank, ref: h.ref, amount: h.amount, senderName: h.sender || null, date: h.time || null };
      out.confirmed = Math.abs(h.amount - amount) <= 0.004; if (!out.confirmed) out.reason = "amount";
      return out;
    });
  }

  confirmSlip.demo = true;
  confirmSlip.byTail = byTail;
  root.confirmSlip = confirmSlip;
  root.Bank = { source: function () { return source; } };
})(this);
