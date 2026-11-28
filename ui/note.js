// Loan note arithmetic. The model only reads the note; this file computes. Browser (window.Note) and node (require).
(function (root) {
  var PER_YEAR = { day: 365, week: 52, month: 12 };
  var CAP_PERSONAL = 0.15, CAP_PICO = 0.36;

  // Periodic rate at which the discounted payments equal the money received (bisection).
  function periodicRate(received, pay, n) {
    if (pay * n <= received) return 0;
    var lo = 0, hi = 1;
    for (var k = 0; k < 100; k++) {
      var r = (lo + hi) / 2, pv = pay * (1 - Math.pow(1 + r, -n)) / r;
      if (pv > received) lo = r; else hi = r;
    }
    return (lo + hi) / 2;
  }

  // f: { principal, repayment, repaymentEvery, periods, upfrontFee }. Returns null when a needed field is missing.
  function compute(f) {
    var ppy = PER_YEAR[f.repaymentEvery], fee = f.upfrontFee || 0;
    if (!(f.principal > 0) || !(f.repayment > 0) || !(f.periods > 0) || !ppy) return null;
    var received = f.principal - fee, total = f.repayment * f.periods;
    if (!(received > 0)) return null;
    var years = f.periods / ppy, r = periodicRate(received, f.repayment, f.periods);
    var simple = (total - received) / received / years, eff = Math.pow(1 + r, ppy) - 1;
    return {
      total: total, interest: total - f.principal, fee: fee, received: received, years: years,
      simple: simple, apr: r * ppy, effective: eff, capPersonal: CAP_PERSONAL, capPico: CAP_PICO,
      overPersonal: eff > CAP_PERSONAL, overPico: eff > CAP_PICO, perDay: f.repayment * ppy / 365
    };
  }

  var api = { compute: compute, periodicRate: periodicRate, PER_YEAR: PER_YEAR, CAP_PERSONAL: CAP_PERSONAL, CAP_PICO: CAP_PICO };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.Note = api;
})(this);
