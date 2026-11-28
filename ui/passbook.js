/* Passbook: a signed, hash-chained copy of the latest sales, carried inside a link. Browser only. */
(function (root) {
  var DAY = 864e5, ST = ['confirmed', 'unconfirmed', 'rejected', 'manual', 'cash'], MAXLEN = 1800, KEEP = 30;
  var subtle = root.crypto && root.crypto.subtle, enc = new TextEncoder(), dec = new TextDecoder();

  function hex(b) { return Array.from(new Uint8Array(b)).map(function (x) { return x.toString(16).padStart(2, '0'); }).join(''); }
  function unhex(s) { var o = new Uint8Array(s.length / 2); for (var i = 0; i < o.length; i++) o[i] = parseInt(s.substr(i * 2, 2), 16); return o; }
  function sha(s) { return subtle.digest('SHA-256', enc.encode(s)).then(hex); }
  function b64(u) { var s = ''; u.forEach(function (c) { s += String.fromCharCode(c); }); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
  function unb64(s) { s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; var r = atob(s), u = new Uint8Array(r.length); for (var i = 0; i < r.length; i++) u[i] = r.charCodeAt(i); return u; }
  function fields(e) { return JSON.stringify([e.m, e.amt, e.bank, e.ref, e.st]); }

  function Writer() { this.a = []; }
  Writer.prototype.byte = function (n) { this.a.push(n); };
  Writer.prototype.bytes = function (u) { for (var i = 0; i < u.length; i++) this.a.push(u[i]); };
  Writer.prototype.vint = function (n) { while (n >= 128) { this.a.push(n % 128 + 128); n = Math.floor(n / 128); } this.a.push(n); };
  function Reader(u) { this.u = u; this.i = 0; }
  Reader.prototype.byte = function () { if (this.i >= this.u.length) throw new Error('short'); return this.u[this.i++]; };
  Reader.prototype.bytes = function (n) { if (this.i + n > this.u.length) throw new Error('short'); var r = this.u.slice(this.i, this.i + n); this.i += n; return r; };
  Reader.prototype.vint = function () { var n = 0, m = 1, b; do { b = this.byte(); n += (b & 127) * m; m *= 128; } while (b & 128); return n; };

  // Layout: alg, public key, name, first day, daily cents, entries in full, anchor, entries (minute gap, cents, bank, ref, status, 2 hash bytes), then the signature.
  function serialize(d) {
    var w = new Writer(), nm = enc.encode(d.name);
    w.byte(d.alg); w.bytes(d.pub); w.vint(nm.length); w.bytes(nm);
    w.vint(d.day0); w.vint(d.daily.length); d.daily.forEach(function (v) { w.vint(v); });
    w.vint(d.total); w.bytes(unhex(d.anchor)); w.vint(d.entries.length);
    var prev = 0;
    d.entries.forEach(function (e) { var g = e.m - prev; w.vint(g >= 0 ? g * 2 : -g * 2 - 1); prev = e.m; w.vint(e.amt); w.vint(e.bank); w.vint(e.ref); w.byte(e.st); w.bytes(unhex(e.h)); });
    return new Uint8Array(w.a);
  }
  function parse(u) {
    var r = new Reader(u), d = { alg: r.byte() };
    d.pub = r.bytes(d.alg === 0 ? 32 : 65); d.name = dec.decode(r.bytes(r.vint()));
    d.day0 = r.vint(); var nd = r.vint(); d.daily = []; for (var i = 0; i < nd; i++) d.daily.push(r.vint());
    d.total = r.vint(); d.anchor = hex(r.bytes(32)); var n = r.vint(), prev = 0; d.entries = [];
    for (i = 0; i < n; i++) { var z = r.vint(); prev += z % 2 ? -(z + 1) / 2 : z / 2; d.entries.push({ m: prev, amt: r.vint(), bank: r.vint(), ref: r.vint(), st: r.byte(), h: hex(r.bytes(2)) }); }
    d.sig = r.bytes(64);
    return d;
  }

  // Vendor key, generated once and kept in IndexedDB. Ed25519 where the browser has it, else ECDSA P-256.
  function idb() { return new Promise(function (ok, no) { var q = indexedDB.open('passbook', 1); q.onupgradeneeded = function () { q.result.createObjectStore('k'); }; q.onsuccess = function () { ok(q.result); }; q.onerror = function () { no(q.error); }; }); }
  function idbGet(db) { return new Promise(function (ok) { var q = db.transaction('k').objectStore('k').get('vendor'); q.onsuccess = function () { ok(q.result); }; q.onerror = function () { ok(null); }; }); }
  function idbPut(db, v) { return new Promise(function (ok) { var t = db.transaction('k', 'readwrite'); t.objectStore('k').put(v, 'vendor'); t.oncomplete = ok; t.onerror = ok; }); }
  function vendorKey() {
    return idb().then(function (db) {
      return idbGet(db).then(function (k) {
        if (k) return k;
        return subtle.generateKey({ name: 'Ed25519' }, false, ['sign', 'verify']).then(function (p) { return { alg: 0, priv: p.privateKey, pub: p.publicKey }; }, function () {
          return subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']).then(function (p) { return { alg: 1, priv: p.privateKey, pub: p.publicKey }; });
        }).then(function (k2) { return idbPut(db, k2).then(function () { return k2; }); });
      });
    });
  }
  var ALG = [{ name: 'Ed25519' }, { name: 'ECDSA', hash: 'SHA-256' }], NAME = ['Ed25519', 'ECDSA P-256'];

  // Resolves { link, included, total, alg } for the latest sales in the ledger.
  function build(rows, c, name) {
    var side = root.Sales ? root.Sales.all() : {};
    var inc = rows.filter(function (e) { var m = side[e.id]; return e.type === 'income' && e.status !== 'rejected' && !(m && m.removed); });
    return vendorKey().then(function (k) {
      return subtle.exportKey('raw', k.pub).then(function (raw) {
        var base = new URL('passbook.html', root.location.href).href.split('#')[0];
        function attempt(keep) {
          var pick = inc.slice(-keep), first = rows.indexOf(pick[0]);
          var d = { alg: k.alg, pub: new Uint8Array(raw), name: name, day0: Math.floor(Date.parse(c.from) / DAY), daily: c.series.map(function (s) { return Math.round(s.v * 100); }), total: inc.length, anchor: first > 0 ? rows[first - 1].hash : '0'.repeat(64), entries: [] };
          var prev = d.anchor, chain = Promise.resolve();
          pick.forEach(function (e) {
            chain = chain.then(function () {
              var x = { m: Math.floor(Date.parse(e.time) / 6e4), amt: Math.round(e.amount * 100), bank: e.bank ? parseInt(e.bank, 10) + 1 : 0, ref: parseInt(String(e.ref || '').replace(/\D/g, '').slice(-9) || '0', 10), st: side[e.id] && side[e.id].cash ? 4 : Math.max(0, ST.indexOf(e.status)) };
              return sha(prev + fields(x)).then(function (h) { x.h = h.slice(0, 4); prev = h; d.entries.push(x); });
            });
          });
          return chain.then(function () {
            var body = serialize(d);
            return subtle.sign(ALG[k.alg], k.priv, body).then(function (s) {
              var all = new Uint8Array(body.length + 64); all.set(body); all.set(new Uint8Array(s), body.length);
              var link = base + '#' + b64(all);
              if (link.length > MAXLEN && keep > 4) return attempt(keep - 2);
              return { link: link, included: pick.length, total: inc.length, alg: NAME[k.alg] };
            });
          });
        }
        return attempt(KEEP);
      });
    });
  }

  // Checks a parsed record. Resolves { sig, bad (first broken entry index or -1), totals }.
  function check(d) {
    var body = serialize(d), keyAlg = d.alg === 0 ? { name: 'Ed25519' } : { name: 'ECDSA', namedCurve: 'P-256' };
    var sig = subtle.importKey('raw', d.pub, keyAlg, false, ['verify']).then(function (k) { return subtle.verify(ALG[d.alg], k, d.sig, body); }).catch(function () { return false; });
    var prev = d.anchor, bad = -1, chain = Promise.resolve();
    d.entries.forEach(function (e, i) {
      chain = chain.then(function () { return sha(prev + fields(e)).then(function (h) { if (bad < 0 && h.slice(0, 4) !== e.h) bad = i; prev = h; }); });
    });
    return Promise.all([sig, chain]).then(function (r) {
      var sums = {}, day0 = d.entries.length ? Math.floor(d.entries[0].m / 1440) : 0, ok = true;
      d.entries.forEach(function (e) { if (ST[e.st] === 'confirmed') { var k = Math.floor(e.m / 1440); sums[k] = (sums[k] || 0) + e.amt; } });
      d.daily.forEach(function (v, i) { var k = d.day0 + i; if (k > day0 && v !== (sums[k] || 0)) ok = false; });
      return { sig: r[0], bad: bad, totals: ok };
    });
  }

  root.Passbook = { build: build, check: check, parse: parse };

  // Statement side: the share button.
  var share = root.document.getElementById('share');
  if (share) share.onclick = function () {
    var rows = root.Statement.readAll(), c = rows.length && root.Statement.compute(rows);
    if (!c) return;
    share.disabled = true;
    build(rows, c, root.document.getElementById('who').textContent).then(function (r) {
      var q = root.qrcode(0, 'M'); q.addData(r.link); q.make();
      var p = root.document.getElementById('sharepanel');
      if (!p) { p = root.document.createElement('div'); p.id = 'sharepanel'; p.className = 'panel glass'; root.document.getElementById('body').appendChild(p); }
      p.innerHTML = '<div class="panel-head"><h2 data-glyph="lender">Share with a lender</h2><span>' + r.included + ' of ' + r.total + ' sales</span></div><div id="shareqr"></div><p class="bar-note" style="margin-top:12px">Signed with ' + r.alg + '</p><div class="acts"><button class="pill-act" id="copy" type="button" data-glyph="link"><span id="copylab">Copy link</span></button><a class="pill-act" id="openpb" data-glyph="share">Open</a></div>';
      root.document.getElementById('openpb').href = r.link;
      var box = root.document.getElementById('shareqr'); box.innerHTML = q.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
      var sv = box.querySelector('svg'); if (sv) { sv.removeAttribute('width'); sv.removeAttribute('height'); sv.style.cssText = 'width:min(100%,336px);height:auto;aspect-ratio:1;background:#fff;border-radius:14px;padding:12px;display:block;margin:0 auto;box-sizing:content-box'; sv.style.width = 'min(calc(100% - 24px),336px)'; }
      root.document.getElementById('copy').onclick = function () { navigator.clipboard.writeText(r.link).then(function () { root.document.getElementById('copylab').textContent = 'Copied'; }); };
      root.passbookLast = { link: r.link, length: r.link.length, version: (q.getModuleCount() - 17) / 4, alg: r.alg, included: r.included };
      p.scrollIntoView();
    }).catch(function (e) { root.passbookLast = { error: String(e) }; alert('Could not build the link: ' + e.message); }).then(function () { share.disabled = false; });
  };

  if (share && root.location.hash === '#share') root.setTimeout(function () { share.click(); }, 0);

  // Lender side.
  if (root.document.getElementById('pbview')) {
    var $ = function (i) { return root.document.getElementById(i); }, baht = function (n) { return '฿' + Math.round(n / 100).toLocaleString('en-GB'); };
    var LABEL = ['checked by the bank', 'not confirmed', 'rejected', 'manual', 'Cash, self-reported'];
    var d = null, orig = null, BANKS = { '002': 'Bangkok Bank', '004': 'Kasikornbank', '006': 'Krungthai', '011': 'TTB', '014': 'SCB', '025': 'Krungsri', '030': 'GSB' };
    var show = function () {
      check(d).then(function (r) {
        var ok = r.sig && r.bad < 0 && r.totals, n = d.entries.length;
        root.document.body.style.background = ok ? '' : 'color-mix(in srgb, var(--bad) 22%, var(--bg))';
        $('headline').textContent = ok ? 'Record intact' : r.bad >= 0 ? 'Record broken at entry ' + (r.bad + 1) : !r.sig ? 'Signature not valid' : 'Totals do not add up';
        $('headline').className = 'headline' + (ok ? '' : ' over');
        $('line').textContent = ok ? n + ' entries, signature valid' : (r.sig ? 'Signature valid' : 'Signature not valid') + (r.totals ? '' : ', totals do not add up');
        $('line').className = 'verdict ' + (ok ? 'pos' : 'bad');
        $('list').innerHTML = '';
        d.entries.map(function (e, k) { return { e: e, k: k }; }).sort(function (x, y) { return y.e.m - x.e.m || y.k - x.k; }).forEach(function (o) {
          var e = o.e, i = o.k, t = new Date(e.m * 6e4), row = root.document.createElement('div');
          row.className = 'row'; row.innerHTML = '<div class="m"><span></span><small></small></div><div class="a"><span></span><em></em></div>';
          row.querySelector('.m span').textContent = e.st === 4 ? 'Cash' : BANKS[String(e.bank - 1).padStart(3, '0')] || 'Entry ' + (i + 1);
          row.querySelector('small').textContent = t.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) + ', ' + t.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
          row.querySelector('.a span').textContent = baht(e.amt); row.querySelector('em').textContent = LABEL[e.st] || ST[e.st];
          if (i === r.bad) row.querySelector('.a span').className = 'bad';
          $('list').appendChild(row);
        });
        $('tamperlab').textContent = d === orig ? 'Change one sale' : 'Undo change';
      });
    };
    try {
      orig = parse(unb64(root.location.hash.slice(1)));
      d = orig;
      var tot = orig.daily.reduce(function (a, b) { return a + b; }, 0), f = function (k) { return new Date((orig.day0 + k) * DAY).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }); };
      $('who').textContent = orig.name;
      $('period').textContent = f(0) + ' to ' + f(orig.daily.length - 1);
      $('conf').textContent = baht(tot);
      $('shown').textContent = orig.entries.length + ' of ' + orig.total;
      $('alg').textContent = 'Signed with ' + ['Ed25519', 'ECDSA P-256'][orig.alg];
      $('tamper').onclick = function () {
        if (d !== orig) d = orig;
        else { d = JSON.parse(JSON.stringify(orig)); d.pub = orig.pub; d.sig = orig.sig; d.entries[Math.min(11, d.entries.length - 1)].amt += 10000; }
        show();
      };
      show();
    } catch (e) { $('headline').textContent = 'No record in this link'; $('tamper').hidden = true; }
  }
})(window);
