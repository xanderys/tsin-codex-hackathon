/* First visit with no ledger seeds the demo stall once. Start empty sets demo.empty, which skips it until Reset demo. A demo ledger from an older seed version is replaced. */
(function () {
  var ls = window.localStorage, list = null, side = {};
  try { list = JSON.parse(ls.getItem('ledger.v1')); } catch (e) { list = null; }
  try { side = JSON.parse(ls.getItem('sales.v1')) || {}; } catch (e) { side = {}; }
  if (ls.getItem('demo.empty')) return;
  var demo = Object.keys(side).some(function (k) { return side[k] && side[k].source === 'demo'; });
  if (list && list.length && !(demo && ls.getItem('demo.seed') !== window.LedgerSeed.VERSION)) return;
  window.LedgerSeed.load(90);
})();
