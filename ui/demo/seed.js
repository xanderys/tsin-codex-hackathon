/* Fictional sample data only. Chain matches ledger.js: hash = SHA-256(prevHash + JSON [id, time, type, amount, bank, ref, status]). */
(function (root) {
  function sha256(s) {
    var K = [], i, j;
    for (i = 2, j = 0; j < 64; i++) {
      var p = true;
      for (var d = 2; d * d <= i; d++) if (i % d === 0) { p = false; break; }
      if (p) { K[j++] = (Math.pow(i, 1 / 3) % 1) * 4294967296 | 0; }
    }
    var H = [];
    for (i = 2, j = 0; j < 8; i++) {
      var q = true;
      for (var e = 2; e * e <= i; e++) if (i % e === 0) { q = false; break; }
      if (q) { H[j++] = (Math.pow(i, 1 / 2) % 1) * 4294967296 | 0; }
    }
    var b = unescape(encodeURIComponent(s)), n = b.length, w = [];
    for (i = 0; i < n; i++) w[i >> 2] |= b.charCodeAt(i) << (24 - (i % 4) * 8);
    w[n >> 2] |= 0x80 << (24 - (n % 4) * 8);
    w[(((n + 8) >> 6) + 1) * 16 - 1] = n * 8;
    for (i = 0; i < w.length; i++) w[i] = w[i] | 0;
    var rr = function (x, c) { return (x >>> c) | (x << (32 - c)); };
    for (var o = 0; o < w.length; o += 16) {
      var x = w.slice(o, o + 16), a = H.slice();
      for (i = 16; i < 64; i++) {
        var s0 = rr(x[i - 15], 7) ^ rr(x[i - 15], 18) ^ (x[i - 15] >>> 3);
        var s1 = rr(x[i - 2], 17) ^ rr(x[i - 2], 19) ^ (x[i - 2] >>> 10);
        x[i] = (x[i - 16] + s0 + x[i - 7] + s1) | 0;
      }
      for (i = 0; i < 64; i++) {
        var t1 = a[7] + (rr(a[4], 6) ^ rr(a[4], 11) ^ rr(a[4], 25)) + ((a[4] & a[5]) ^ (~a[4] & a[6])) + K[i] + x[i];
        var t2 = (rr(a[0], 2) ^ rr(a[0], 13) ^ rr(a[0], 22)) + ((a[0] & a[1]) ^ (a[0] & a[2]) ^ (a[1] & a[2]));
        a = [(t1 + t2) | 0, a[0], a[1], a[2], (a[3] + t1) | 0, a[4], a[5], a[6]];
      }
      for (i = 0; i < 8; i++) H[i] = (H[i] + a[i]) | 0;
    }
    return H.map(function (h) { return ('00000000' + (h >>> 0).toString(16)).slice(-8); }).join('');
  }

  function link(prev, e) { return sha256(prev + JSON.stringify([e.id, e.time, e.type, e.amount, e.bank, e.ref, e.status])); }

  function build(days, end) {
    var now = Date.now(), seed = 7, banks = ['004', '014', '006', '002'], out = [], prev = '0', n = 0, side = {};
    // Dish and price match the default menu in menu.js, so amount = price x quantity.
    var dishes = [['Pad krapow', 60], ['Khao soi', 70], ['Som tam', 45], ['Mango sticky rice', 80], ['Moo ping skewer', 15], ['Thai iced tea', 35]];
    var weight = [28, 20, 16, 12, 14, 10];
    function rnd() { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; }
    function add(t, type, amount, bank, ref, status) {
      var e = { id: 'e' + (++n), time: t.toISOString(), type: type, amount: amount, bank: bank, ref: ref, status: status, prevHash: prev };
      var h = link(prev, e);
      e.hash = h; out.push(e);
      prev = h;
    }
    var day0 = Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate()) - (days - 1) * 864e5;
    for (var d = 0; d < days; d++) {
      var base = day0 + d * 864e5, dow = new Date(base).getUTCDay();
      if (dow === 1 && rnd() < 0.8) continue;
      if (rnd() < 0.06) continue;
      var sales = 6 + Math.floor(rnd() * 9) + (dow === 5 || dow === 6 ? 5 : 0);
      add(new Date(base + 2 * 36e5), 'cost', 150 + Math.floor(rnd() * 5) * 50, null, null, 'manual');
      for (var k = 0; k < sales; k++) {
        var t = new Date(base + (4 + Math.floor(rnd() * 10) + rnd() * 0.9) * 36e5);
        if (t.getTime() > now) t = new Date(now - Math.floor(rnd() * 5 * 36e5) - 6e4);
        var pick = rnd() * 100, di = 0;
        while (di < weight.length - 1 && pick >= weight[di]) { pick -= weight[di]; di++; }
        var qty = rnd() < 0.6 ? 1 : rnd() < 0.7 ? 2 : 3, unlisted = rnd() < 0.07, amt = dishes[di][1] * qty;
        add(t, 'income', amt, banks[Math.floor(rnd() * 4)], 'PP' + (100000 + n * 37), rnd() < 0.04 ? 'rejected' : rnd() < 0.12 ? 'unconfirmed' : 'confirmed');
        if (!unlisted) side[out[out.length - 1].id] = { itemName: dishes[di][0], qty: qty, menuPrice: dishes[di][1], mismatch: false, source: 'demo' };
      }
    }
    // Payer names from their own generator, so the entries and the chain stay as they were.
    var s2 = 99, first = ['Anong', 'Boonmee', 'Chanida', 'Daeng', 'Kanya', 'Kittisak', 'Lamai', 'Manee', 'Nattapong', 'Niran', 'Orathai', 'Pakorn', 'Pim', 'Ratana', 'Sakda', 'Siriporn', 'Sunee', 'Thana', 'Wanida', 'Yupin'];
    function r2() { s2 = (s2 * 1664525 + 1013904223) % 4294967296; return s2 / 4294967296; }
    function payer(i) { return first[i % first.length] + ' ' + String.fromCharCode(65 + Math.floor(i / first.length) % 26) + '. Demo'; }
    out.forEach(function (e) {
      if (e.type !== 'income') return;
      var who = r2() < 0.4 ? payer(Math.floor(r2() * 30)) : payer(30 + Math.floor(r2() * 490));
      side[e.id] = Object.assign(side[e.id] || {}, { senderName: who });
    });
    out.side = side;
    return out;
  }

  // Ring demo (decision 26): two transfers from one name and a cost paid back to it two days later. In memory only.
  function ring(rows, side, payees) {
    if (!rows.length) return { rows: rows, side: side, payees: payees };
    var last = rows[rows.length - 1], day = Date.parse(last.time.slice(0, 10)) - 6 * 864e5, s = Object.assign({}, side), p = Object.assign({}, payees);
    var add = [
      { id: 'ring1', time: new Date(day + 4.2 * 36e5).toISOString(), type: 'income', amount: 10000, bank: '014', ref: 'PPRING1', status: 'confirmed', hash: '' },
      { id: 'ring2', time: new Date(day + 8.7 * 36e5).toISOString(), type: 'income', amount: 10000, bank: '014', ref: 'PPRING2', status: 'confirmed', hash: '' },
      { id: 'ring3', time: new Date(day + 2 * 864e5 + 2 * 36e5).toISOString(), type: 'cost', amount: 10000, bank: null, ref: null, status: 'manual', hash: '' }
    ];
    s.ring1 = { senderName: 'Preecha Demo', source: 'demo' }; s.ring2 = { senderName: 'Preecha Demo', source: 'demo' };
    p.ring3 = 'Preecha Demo';
    // Before the last entry, so the record head and fingerprint stay those of the saved chain.
    return { rows: rows.slice(0, -1).concat(add, [last]), side: s, payees: p };
  }

  function load(days) {
    var rows = build(days || 90, new Date());
    root.localStorage.setItem(root.Ledger ? root.Ledger.KEY : 'ledger.v1', JSON.stringify(rows));
    root.localStorage.setItem('sales.v1', JSON.stringify(rows.side));
    return rows.length;
  }

  var api = { sha256: sha256, link: link, build: build, load: load, ring: ring };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.LedgerSeed = api;
})(typeof window !== 'undefined' ? window : globalThis);
