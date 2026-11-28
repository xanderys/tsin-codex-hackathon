/* Customers: regulars recognised from who paid. Computed from the ledger (ledger.v1) and the sales side map (sales.v1); the only own store is customers.v1 for what the vendor adds.
   Customers.key(entry, meta)  -> "a:<bank>:<masked account>" when the slip gave an account, else "n:<normalised name>", or null (cash, no name).
   Customers.all(now?)         -> [customer], newest first. customer: { key, name, bank, visits, total, avg, first, last, tag, visits30, weeks[12], day, hour, dishes[{name, qty}], entries[{id, time, amount, status}], nickname, note, star }
                                  tag: "New" (1 visit), "Returning", "Regular" (4+ visits in 30 days), "Lapsed" (was a regular, not seen for 14 days).
   Customers.get(key, now?)    -> customer or null.
   Customers.forEntry(entry)   -> customer who paid that entry, or null.
   Customers.greeting(entry)   -> "Somsak P., 6th visit, usually Pad krapow" or "First time here" (for the verdict screen), or "" for cash.
   Customers.signals(now?)     -> { seen, returning, returningSharePct, regulars, regularsThisWeek, lapsed[names], topFiveSharePct, avgVisits, newPerWeek[{week, count}] } for income from named payers.
   Customers.set(key, patch)   -> saves { nickname, note, star } in customers.v1.
   Names and accounts are kept as the slip showed them; masked slips can merge two people under one key. */
(function (root) {
  var DAY = 864e5, VK = "customers.v1", WD = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  var BANKS = { "002": "Bangkok Bank", "004": "Kasikornbank", "006": "Krungthai", "011": "TTB", "014": "SCB", "025": "Krungsri", "030": "GSB" };
  var TITLE = /^(mr|mrs|ms|miss|khun|นางสาว|นาย|นาง)\.?\s+/i;

  function ls() { return root.localStorage; }
  function read(k, d) { try { return JSON.parse(ls().getItem(k)) || d; } catch (x) { return d; } }
  function norm(n) { n = String(n || "").trim().replace(/\s+/g, " ").toLowerCase(); while (TITLE.test(n)) n = n.replace(TITLE, ""); return n; }
  // Bank is not part of the name key: the sample record draws a bank per sale, and a real payer can switch apps.
  function key(e, m) {
    m = m || {};
    if (!e || e.type !== "income" || m.cash || e.status === "manual") return null;
    if (m.senderAccount) return "a:" + (e.bank || "") + ":" + String(m.senderAccount).replace(/\s+/g, "").toLowerCase();
    var n = norm(m.senderName); return n ? "n:" + n : null;
  }
  function mine() { return read(VK, {}); }
  function set(k, patch) { var v = mine(); v[k] = Object.assign(v[k] || {}, patch); ls().setItem(VK, JSON.stringify(v)); return v[k]; }
  function dishes(m) { return m.items && m.items.length ? m.items : m.itemName && !/,/.test(m.itemName) ? [{ name: m.itemName, qty: m.qty || 1 }] : []; }
  function top(o) { return Object.keys(o).sort(function (a, b) { return o[b] - o[a]; })[0]; }

  function build(now) {
    now = now || Date.now();
    var rows = root.Ledger ? Ledger.all() : [], side = read("sales.v1", {}), v = mine(), by = {};
    rows.forEach(function (e) {
      var m = side[e.id] || {}; if (e.status === "rejected" || m.removed) return;
      var k = key(e, m); if (!k) return;
      var c = by[k] || (by[k] = { key: k, name: String(m.senderName || "").trim(), banks: {}, entries: [], D: {}, H: {}, dish: {} });
      var t = Date.parse(e.time), d = new Date(t);
      c.entries.push({ id: e.id, time: e.time, amount: Number(e.amount) || 0, status: e.status, t: t });
      if (e.bank) c.banks[e.bank] = (c.banks[e.bank] || 0) + 1;
      c.D[d.getDay()] = (c.D[d.getDay()] || 0) + 1; c.H[d.getHours()] = (c.H[d.getHours()] || 0) + 1;
      dishes(m).forEach(function (i) { if (i.name) c.dish[i.name] = (c.dish[i.name] || 0) + (Number(i.qty) || 1); });
    });
    var sow = new Date(now); sow.setHours(0, 0, 0, 0); sow = sow.getTime() - ((new Date(now).getDay() + 6) % 7) * DAY;
    return Object.keys(by).map(function (k) {
      var c = by[k], es = c.entries.sort(function (a, b) { return a.t - b.t; }), u = v[k] || {};
      var total = es.reduce(function (s, x) { return s + x.amount; }, 0), last = es[es.length - 1].t, first = es[0].t;
      var v30 = es.filter(function (x) { return x.t > now - 30 * DAY; }).length;
      var wasRegular = es.some(function (x, i) { return es.filter(function (y) { return y.t <= x.t && y.t > x.t - 30 * DAY; }).length >= 4; });
      var tag = es.length === 1 ? "New" : v30 >= 4 && now - last < 14 * DAY ? "Regular" : wasRegular && now - last >= 14 * DAY ? "Lapsed" : "Returning";
      var weeks = []; for (var w = 11; w >= 0; w--) { var a = sow - w * 7 * DAY; weeks.push(es.filter(function (x) { return x.t >= a && x.t < a + 7 * DAY; }).length); }
      var h = top(c.H);
      return {
        key: k, name: c.name, bank: BANKS[top(c.banks)] || top(c.banks) || null, visits: es.length, total: Math.round(total * 100) / 100,
        avg: Math.round(total / es.length), first: new Date(first).toISOString(), last: new Date(last).toISOString(), tag: tag, visits30: v30, weeks: weeks,
        day: WD[top(c.D)], hour: h != null ? String(h).padStart(2, "0") + ":00" : null,
        dishes: Object.keys(c.dish).sort(function (a, b) { return c.dish[b] - c.dish[a]; }).slice(0, 3).map(function (n) { return { name: n, qty: c.dish[n] }; }),
        entries: es.map(function (x) { return { id: x.id, time: x.time, amount: x.amount, status: x.status }; }).reverse(),
        nickname: u.nickname || "", note: u.note || "", star: !!u.star
      };
    }).sort(function (a, b) { return Date.parse(b.last) - Date.parse(a.last); });
  }

  function get(k, now) { return build(now).filter(function (c) { return c.key === k; })[0] || null; }
  function forEntry(e) { var k = key(e, read("sales.v1", {})[e && e.id]); return k ? get(k) : null; }
  function nth(n) { var s = ["th", "st", "nd", "rd"], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); }
  function greeting(e) {
    var m = read("sales.v1", {})[e && e.id] || {}; if (!key(e, m)) return "";
    var c = forEntry(e); if (!c || c.visits <= 1) return "First time here";
    return (c.nickname || c.name) + ", " + nth(c.visits) + " visit" + (c.dishes[0] ? ", usually " + c.dishes[0].name : "");
  }

  function signals(now) {
    now = now || Date.now();
    var cs = build(now), tot = cs.reduce(function (s, c) { return s + c.total; }, 0), ret = cs.filter(function (c) { return c.visits > 1; });
    var byTotal = cs.slice().sort(function (a, b) { return b.total - a.total; });
    var sow = new Date(now); sow.setHours(0, 0, 0, 0); sow = sow.getTime() - ((new Date(now).getDay() + 6) % 7) * DAY;
    var nw = []; for (var w = 11; w >= 0; w--) { var a = sow - w * 7 * DAY; nw.push({ week: new Date(a).toISOString().slice(0, 10), count: cs.filter(function (c) { var f = Date.parse(c.first); return f >= a && f < a + 7 * DAY; }).length }); }
    var pc = function (x) { return tot ? Math.round(x / tot * 100) : 0; }, sum = function (l) { return l.reduce(function (s, c) { return s + c.total; }, 0); };
    return {
      seen: cs.length, returning: ret.length, returningSharePct: pc(sum(ret)),
      regulars: cs.filter(function (c) { return c.tag === "Regular"; }).length,
      regularsThisWeek: cs.filter(function (c) { return c.tag === "Regular" && Date.parse(c.last) >= sow; }).length,
      lapsed: cs.filter(function (c) { return c.tag === "Lapsed"; }).map(function (c) { return c.nickname || c.name; }),
      topFiveSharePct: pc(sum(byTotal.slice(0, 5))),
      avgVisits: cs.length ? Math.round(cs.reduce(function (s, c) { return s + c.visits; }, 0) / cs.length * 10) / 10 : 0,
      newPerWeek: nw
    };
  }

  root.Customers = { key: key, all: build, get: get, forEntry: forEntry, greeting: greeting, signals: signals, set: set, norm: norm };
})(typeof window !== "undefined" ? window : globalThis);
