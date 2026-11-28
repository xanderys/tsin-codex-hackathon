/* First visit with no ledger seeds the demo stall once. Start empty sets demo.empty, which skips it until Reset demo. */
(function () {
  var ls = window.localStorage, list = null;
  try { list = JSON.parse(ls.getItem('ledger.v1')); } catch (e) { list = null; }
  if ((list && list.length) || ls.getItem('demo.empty')) return;
  window.LedgerSeed.load(90);
})();
