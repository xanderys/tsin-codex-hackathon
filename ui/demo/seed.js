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

  var NAMES = ['Somsak P.', 'Malai K.', 'Anan S.', 'Pimchai R.', 'Niran T.', 'Kanya W.', 'Boonmee L.', 'Siriporn C.', 'Chai M.', 'Ploy N.', 'Wichai D.', 'Aree J.', 'Prasert B.', 'Lek H.', 'Napat S.', 'Duangjai P.', 'Somchai K.', 'Ratree A.', 'Thanin W.', 'Nok V.',
    'Kritsana T.', 'Mayuree S.', 'Pongsak R.', 'Orn C.', 'Surat L.', 'Jintana M.', 'Arthit N.', 'Busaba K.', 'Weerasak P.', 'Tida B.', 'Manit S.', 'Rungnapa D.', 'Chaiyan T.', 'Suda H.', 'Narong W.', 'Pranee J.', 'Kittisak A.', 'Wanida L.', 'Samran C.', 'Ladda R.',
    'Anucha M.', 'Sunisa K.', 'Direk P.', 'Nittaya S.', 'Tawan B.', 'Chalerm N.', 'Patcharee T.', 'Uthai V.', 'Supranee D.', 'Kamol H.', 'Yaowaluk S.', 'Banchong W.', 'Saowanee L.', 'Preecha R.', 'Amporn K.', 'Vichit M.', 'Nuch P.', 'Teerapong J.', 'Orapin C.', 'Sakda T.'];
  var DISHES = [['Pad krapow', 60], ['Khao soi', 70], ['Som tam', 45], ['Mango sticky rice', 80], ['Moo ping skewer', 15], ['Thai iced tea', 35]];
  var DWEIGHT = [28, 20, 16, 12, 14, 10];
  var HOURS = [[7, 10], [8, 12], [9, 8], [10, 7], [11, 22], [12, 30], [13, 18], [14, 8], [15, 5], [16, 6], [17, 12], [18, 14], [19, 6]];
  var HW = HOURS.map(function (h) { return h[1]; });
  var MERCH = { market: 'Baan Suan Fresh Market', gas: 'Ban Mai Gas Supply', ice: 'Somchai Ice Depot', pack: 'Krabi Pack Supplies' };

  function pickW(rnd, w) { var p = rnd() * w.reduce(function (a, b) { return a + b; }, 0), i = 0; while (i < w.length - 1 && p >= w[i]) { p -= w[i]; i++; } return i; }

  // A stall mid-trade: `days` days ending today, times in the phone's own zone, today running up to a few minutes ago.
  function build(days, end) {
    var real = end.getTime(), at730 = new Date(end.getFullYear(), end.getMonth(), end.getDate(), 7, 30).getTime(), pre = real < at730, now = pre ? new Date(end.getFullYear(), end.getMonth(), end.getDate() - 1, 19, 30).getTime() : Math.min(real, new Date(end.getFullYear(), end.getMonth(), end.getDate(), 19, 30).getTime()), seed = 7, banks = ['004', '014', '006', '002'], out = [], prev = '0', n = 0, side = {}, merchants = {}, ev = [], orders = [];
    var payW = NAMES.map(function (x, i) { return 1 / (i + 12); });
    function rnd() { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; }
    function at(day, h, m) { return new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m, Math.floor(rnd() * 60)).getTime(); }
    function items(list) { return list.map(function (x) { return { name: DISHES[x[0]][0], price: DISHES[x[0]][1], qty: x[1] }; }); }
    function basket() {
      var d = pickW(rnd, DWEIGHT), q = rnd() < 0.6 ? 1 : rnd() < 0.7 ? 2 : 3, l = [[d, q]];
      if (rnd() < 0.22) { var d2 = pickW(rnd, DWEIGHT); if (d2 !== d) l.push([d2, 1]); }
      return items(l);
    }
    function total(it) { return it.reduce(function (s, i) { return s + i.price * i.qty; }, 0); }
    function label(it) { return it.map(function (i) { return i.name + (i.qty > 1 ? ' x' + i.qty : ''); }).join(', '); }
    function sale(t, it, status, cash, extra) {
      var one = it.length === 1, bank = cash ? null : banks[Math.floor(rnd() * 4)];
      ev.push({ t: t, type: 'income', amount: total(it), bank: bank, status: status, cash: cash,
        side: Object.assign({ itemName: one ? it[0].name : label(it), qty: one ? it[0].qty : 1, items: it, menuPrice: one ? it[0].price : undefined, mismatch: false, source: 'demo' }, extra) });
      return ev[ev.length - 1];
    }
    function cost(t, amount, who) { ev.push({ t: t, type: 'cost', amount: amount, status: 'manual', merchant: MERCH[who] }); }

    var today = new Date(now), lastGas = -9, lastPack = -7, todayRows = [];
    for (var d = 0; d < days; d++) {
      var back = days - 1 - d, day = new Date(today.getFullYear(), today.getMonth(), today.getDate() - back), dow = day.getDay(), isToday = back === 0;
      if (!isToday && ((dow === 1 && rnd() < 0.8) || rnd() < 0.06)) continue;
      var count = 9 + Math.floor(rnd() * 8) + (dow === 5 || dow === 6 ? 6 : 0);
      cost(at(day, 8, 40 + Math.floor(rnd() * 3) * 5), 240 + Math.floor(rnd() * 8) * 20, 'market');
      if (isToday || rnd() < 0.55) cost(at(day, 8, 55), rnd() < 0.5 ? 60 : 90, 'ice');
      if (d - lastGas >= 8 && rnd() < 0.5) { cost(at(day, 9, 5), 380, 'gas'); lastGas = d; }
      if (d - lastPack >= 6 && rnd() < 0.5) { cost(at(day, 9, 15), 180 + Math.floor(rnd() * 3) * 40, 'pack'); lastPack = d; }
      for (var k = 0; k < count; k++) {
        var hr = HOURS[pickW(rnd, HW)][0], t = at(day, hr, Math.floor(rnd() * 60)), it = basket(), r = rnd(), cashy = rnd() < (isToday ? 0.16 : 0.09), who = NAMES[pickW(rnd, payW)];
        if (cashy) { var c = sale(t, it, 'unconfirmed', true, { cash: true, reviewed: true }); if (isToday) todayRows.push(c); }
        else { var x = sale(t, it, r < 0.02 ? 'rejected' : r < 0.07 ? 'unconfirmed' : 'confirmed', false, { senderName: who }); if (isToday) todayRows.push(x); }
      }
    }
    // Today: only sales up to a few minutes ago. The last transfers are not checked yet; the Till kept them.
    var gone = ev.filter(function (e) { return e.type === 'income' && e.t > now - 24e4; });
    ev = ev.filter(function (e) { return gone.indexOf(e) < 0 && e.t <= now; });
    var xfer = todayRows.filter(function (e) { return !e.cash && ev.indexOf(e) >= 0; }).sort(function (a, b) { return a.t - b.t; });
    xfer.forEach(function (e) { e.status = 'confirmed'; });
    xfer.slice(-3).forEach(function (e) { e.status = 'unconfirmed'; e.side.reviewed = true; });
    var dayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 7, 30).getTime();
    if (now - 41 * 6e4 > dayStart) ev.push({ t: now - 41 * 6e4, type: 'income', amount: 120, bank: '014', status: 'unconfirmed', side: { itemName: '', senderName: 'Ratana K.', source: 'demo' } });
    if (now - 26 * 6e4 > dayStart) ev.push({ t: now - 26 * 6e4, type: 'income', amount: 60, bank: '004', status: 'rejected', ref: 'PP999001', side: { itemName: 'Pad krapow', qty: 1, items: items([[0, 1]]), senderName: 'Boonmee L.', source: 'demo' } });

    ev.forEach(function (e, i) { e.q = i; });
    ev.sort(function (a, b) { return a.t - b.t || a.q - b.q; });
    var todayStr = today.toDateString(), on = 0;
    ev.forEach(function (x) {
      var e = { id: x.t.toString(36) + ('000000' + (++n).toString(36)).slice(-6), time: new Date(x.t).toISOString(), type: x.type, amount: x.amount, bank: x.bank || null,
        ref: x.type === 'income' && !x.cash ? (x.ref || 'PP' + (100000 + n * 37)) : null, status: x.status, prevHash: prev };
      e.hash = link(prev, e); out.push(e); prev = e.hash;
      if (x.merchant) merchants[e.id] = x.merchant;
      if (!x.side) return;
      side[e.id] = x.side;
      if (new Date(x.t).toDateString() === todayStr && x.status !== 'rejected' && x.side.items && x.side.itemName) {
        var o = { id: 'o' + x.t.toString(36), n: ++on, time: new Date(x.t - 9e4).toISOString(), items: x.side.items, total: x.amount, status: 'done', entryId: e.id };
        orders.push(o); x.side.order = o.id; x.side.orderChecked = true; x.side.till = true;
        if (x.cash) { var tend = x.amount < 100 ? Math.ceil((x.amount + 1) / 20) * 20 : Math.ceil(x.amount / 100) * 100; x.side.tendered = tend; x.side.change = tend - x.amount; }
      }
    });
    if (!pre) orders.push({ id: 'o' + (now - 3e5).toString(36), n: ++on, time: new Date(now - 3e5).toISOString(), items: items([[0, 2], [5, 1]]), total: 155, status: 'open' });
    if (!pre) orders.push({ id: 'o' + (now - 4e4).toString(36), n: ++on, time: new Date(now - 4e4).toISOString(), items: items([[2, 1], [4, 4]]), total: 105, status: 'open' });
    out.side = side; out.merchants = merchants; out.orders = orders;
    out.debts = [
      { id: 'notenoi', name: 'Auntie Noi (daily loan)', short: 'IN', hue: 28, kind: 'Informal', loan: 9500, pay: 260, n: 45, ppy: 365, left: 17, next: 'Tomorrow', day: 1 },
      { id: 'notelek', name: 'Khun Lek (neighbour)', short: 'IN', hue: 28, kind: 'Informal', loan: 1500, pay: 400, n: 4, ppy: 52, left: 2, next: 'In 3 days', day: 3 }
    ];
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
    var rows = build(days || 90, new Date()), ls = root.localStorage;
    ls.setItem(root.Ledger ? root.Ledger.KEY : 'ledger.v1', JSON.stringify(rows));
    ls.setItem('sales.v1', JSON.stringify(rows.side));
    ls.setItem('ledger.merchants', JSON.stringify(rows.merchants));
    ls.setItem('orders', JSON.stringify(rows.orders));
    ls.setItem('debts.notes', JSON.stringify(rows.debts));
    ls.setItem('vendor.name.v1', 'Malee Demo');
    ls.setItem('vendor.promptpay', '0812345678');
    ls.removeItem('demo.empty');
    return rows.length;
  }

  var api = { sha256: sha256, link: link, build: build, load: load, ring: ring };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.LedgerSeed = api;
})(typeof window !== 'undefined' ? window : globalThis);
