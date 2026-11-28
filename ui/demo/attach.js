/* Sample attachments for the newest seeded sales (decision 51): a drawn slip and a dish photo. Runs on every load; fills only what is missing and never touches a sale the user scanned. */
(function () {
  if (!window.indexedDB || !window.Sales || !window.Slip || !window.qrcode) return;
  var PHOTO = { "Pad krapow": "pad-krapow", "Khao soi": "khao-soi", "Som tam": "som-tam", "Mango sticky rice": "mango-sticky-rice", "Thai iced tea": "thai-iced-tea" };
  var list = [], side = Sales.all();
  try { list = JSON.parse(localStorage.getItem("ledger.v1")) || []; } catch (e) { return; }
  var dish = function (m) { return m.items && m.items.length === 1 && PHOTO[m.items[0].name] ? m.items[0].name : null; };
  var pick = list.filter(function (e) {
    var m = side[e.id];
    return e.type === "income" && e.status !== "rejected" && m && m.source === "demo" && dish(m) && (!m.imageId || /^demo-/.test(m.imageId));
  }).sort(function (a, b) { return a.time < b.time ? 1 : -1; }).slice(0, 8);
  if (!pick.length) return;

  // Same layout as the slips in demo/slips.html, at the row's bank, amount, reference and time.
  function slip(e, m) {
    var W = 600, H = 800, c = document.createElement("canvas"); c.width = W; c.height = H;
    var x = c.getContext("2d"), p2 = function (n) { return String(n).padStart(2, "0"); }, t = new Date(e.time);
    x.fillStyle = "#fff"; x.fillRect(0, 0, W, H); x.fillStyle = "#000";
    x.font = "700 34px Satoshi, sans-serif"; x.fillText("Transfer successful", 40, 70);
    x.font = "500 24px Satoshi, sans-serif"; x.fillText(Slip.BANKS[e.bank] || e.bank, 40, 110);
    var q = qrcode(0, "M"); q.addData(Slip.build(e.bank, e.ref)); q.make();
    var n = q.getModuleCount(), cell = Math.floor(400 / n), size = cell * n, ox = Math.round((W - size) / 2), oy = 150;
    for (var r = 0; r < n; r++) for (var k = 0; k < n; k++) if (q.isDark(r, k)) x.fillRect(ox + k * cell, oy + r * cell, cell, cell);
    x.font = "700 56px Satoshi, sans-serif"; x.fillText("฿" + Number(e.amount).toFixed(2), 40, oy + size + 80);
    x.font = "500 24px Satoshi, sans-serif";
    x.fillText("To " + (localStorage.getItem("vendor.name.v1") || "Malee Demo"), 40, oy + size + 125);
    x.fillText("Ref " + e.ref, 40, oy + size + 160);
    x.fillText("From " + (m.senderName || "Somchai Demo"), 40, oy + size + 195);
    x.fillText(t.getFullYear() + "-" + p2(t.getMonth() + 1) + "-" + p2(t.getDate()) + "  " + p2(t.getHours()) + ":" + p2(t.getMinutes()), 40, oy + size + 230);
    var o = document.createElement("canvas"); o.width = 420; o.height = 560; o.getContext("2d").drawImage(c, 0, 0, o.width, o.height);
    return o.toDataURL("image/jpeg", 0.7);
  }

  var open = new Promise(function (ok, no) {
    var r = indexedDB.open("slipimgs", 1);
    r.onupgradeneeded = function () { r.result.createObjectStore("img", { keyPath: "id" }); };
    r.onsuccess = function () { ok(r.result); }; r.onerror = function () { no(r.error); };
  });
  var fonts = document.fonts && document.fonts.load ? Promise.all([document.fonts.load("700 34px Satoshi"), document.fonts.load("500 24px Satoshi")]).catch(function () {}) : Promise.resolve();
  Promise.all([open, fonts]).then(function (v) {
    var d = v[0], ids = [];
    pick.forEach(function (e) { ids.push("demo-s-" + e.id, "demo-p-" + e.id); });
    return Promise.all(ids.map(function (id) {
      return new Promise(function (ok) { var g = d.transaction("img").objectStore("img").get(id); g.onsuccess = function () { ok(!!g.result); }; g.onerror = function () { ok(true); }; });
    })).then(function (have) {
      var st = d.transaction("img", "readwrite").objectStore("img");
      pick.forEach(function (e, i) {
        var m = side[e.id], name = dish(m);
        if (!have[2 * i]) st.put({ id: "demo-s-" + e.id, entryId: e.id, time: e.time, url: slip(e, m), kind: "slip", title: "Payment slip", rows: [] });
        if (!have[2 * i + 1]) st.put({ id: "demo-p-" + e.id, entryId: e.id, time: e.time, url: "demo/photos/" + PHOTO[name] + ".jpg", kind: "product", title: name, rows: [] });
        if (!m.imageId) Sales.put(e.id, { imageId: "demo-s-" + e.id, productImageId: "demo-p-" + e.id, productName: name });
      });
    });
  }).catch(function () {});
})();
