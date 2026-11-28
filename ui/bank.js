// Bank lookup. Demo implementation: confirms references listed in demo-bank.json.
// Replace with a real lookup of the same signature. Resolves { confirmed, reason?, amount? }.
(function (root) {
  function confirmSlip(q) {
    return fetch("demo-bank.json", { cache: "no-store" }).then(function (r) {
      if (!r.ok) throw new Error("Bank lookup unavailable");
      return r.json();
    }).then(function (list) {
      var hit = list.filter(function (x) { return x.bank === q.bank && x.ref === q.ref; })[0];
      if (!hit) return { confirmed: false, reason: "unknown" };
      if (q.amount != null && Math.abs(hit.amount - q.amount) > 0.004) return { confirmed: false, reason: "amount", amount: hit.amount };
      return { confirmed: true, amount: hit.amount };
    });
  }
  confirmSlip.demo = true;
  root.confirmSlip = confirmSlip;
})(this);
