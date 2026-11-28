// Charge: an exact-amount PromptPay QR for the current order.
(function () {
  var NUM = "vendor.promptpay", NAME = "vendor.name", DEFAULT_NUM = "0812345678";
  var $ = function (id) { return document.getElementById(id); };
  var qty = {};
  function get(k, d) { try { return localStorage.getItem(k) || d; } catch (e) { return d; } }
  function put(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function baht(n) { return "฿" + (Math.round(n * 100) % 100 ? n.toFixed(2) : String(Math.round(n))); }
  var menu = Menu.get();

  function order() {
    var total = 0, list = [];
    menu.forEach(function (m, i) { var q = qty[i] || 0; if (q) { total += q * Number(m.price); list.push(m.name + ":" + q); } });
    return { total: total, items: list.join(",") };
  }

  function drawItems() {
    $("items").innerHTML = menu.map(function (m, i) {
      var q = qty[i] || 0;
      return '<div class="row" data-i="' + i + '" data-d="1" style="grid-template-columns:1fr auto auto;min-height:68px;cursor:pointer">' +
        '<span class="m" style="font-size:17px">' + esc(m.name) + '<small>' + baht(Number(m.price)) + '</small></span>' +
        '<span class="a" style="font-size:20px;min-width:24px">' + (q || "") + '</span>' +
        '<button class="step" type="button" data-i="' + i + '" data-d="-1" aria-label="Remove one"' + (q ? "" : " disabled") + ' style="width:48px;height:48px"><svg viewBox="0 0 24 24"><path d="M6 12h12"/></svg></button></div>';
    }).join("");
  }

  function drawQr(payload) {
    var q = qrcode(0, "M"); q.addData(payload); q.make();
    var n = q.getModuleCount(), cell = Math.floor(320 / (n + 8)), size = cell * (n + 8), c = $("qr"), x = c.getContext("2d");
    c.width = c.height = size;
    x.fillStyle = "#fff"; x.fillRect(0, 0, size, size);
    x.fillStyle = "#000";
    for (var r = 0; r < n; r++) for (var k = 0; k < n; k++) if (q.isDark(r, k)) x.fillRect((k + 4) * cell, (r + 4) * cell, cell, cell);
  }

  function update() {
    var o = order(), num = get(NUM, DEFAULT_NUM), nm = get(NAME, ""), p;
    $("total").textContent = baht(o.total);
    $("payee").textContent = (nm ? nm + ", " : "") + num;
    try { p = PromptPay.build({ mobile: num, amount: o.total }); } catch (e) { p = null; }
    if (p) drawQr(p);
    $("verify").href = "index.html#verify" + (o.total ? "?amount=" + o.total + "&items=" + encodeURIComponent(o.items) : "");
    drawItems();
  }

  $("items").addEventListener("click", function (e) {
    var t = e.target.closest("[data-i]"); if (!t || t.disabled) return;
    var i = t.getAttribute("data-i"), d = Number(t.getAttribute("data-d"));
    qty[i] = Math.max(0, (qty[i] || 0) + d); update();
  });
  $("name").value = get(NAME, ""); $("num").value = get(NUM, DEFAULT_NUM);
  $("name").addEventListener("change", function () { put(NAME, this.value.trim()); update(); });
  $("num").addEventListener("change", function () {
    var v = this.value.replace(/\D/g, "");
    if (/^0\d{9}$/.test(v)) put(NUM, v); else this.value = get(NUM, DEFAULT_NUM);
    update();
  });
  update();
})();
