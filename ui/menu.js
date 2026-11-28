// Vendor menu and the side map of sale details by ledger entry id. Neither touches the hash chain.
(function (root) {
  var MK = "menu.v1", SK = "sales.v1";
  var DEFAULT = [
    { name: "Pad krapow", price: 60 }, { name: "Khao soi", price: 70 }, { name: "Som tam", price: 45 },
    { name: "Mango sticky rice", price: 80 }, { name: "Moo ping skewer", price: 15 }, { name: "Thai iced tea", price: 35 }
  ];
  function load(k, d) { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } }

  var Menu = {
    get: function () { var m = load(MK, null); return m && m.length ? m : DEFAULT.slice(); },
    set: function (m) { localStorage.setItem(MK, JSON.stringify(m)); },
    names: function () { return Menu.get().map(function (x) { return x.name; }).filter(Boolean); },
    price: function (name) { var x = Menu.get().filter(function (m) { return m.name === name; })[0]; return x ? Number(x.price) : null; }
  };

  // { itemName, qty, mismatch, paidAt, receiver, reviewed, removed }
  var Sales = {
    all: function () { return load(SK, {}); },
    get: function (id) { return Sales.all()[id] || null; },
    put: function (id, patch) { var m = Sales.all(); m[id] = Object.assign(m[id] || {}, patch); localStorage.setItem(SK, JSON.stringify(m)); return m[id]; }
  };

  root.Menu = Menu; root.Sales = Sales;

  var box = document.getElementById("menu-rows");
  if (!box) return;
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  var draft = null;
  function draw() {
    var m = Menu.get().concat(draft ? [draft] : []);
    box.innerHTML = m.map(function (x, i) {
      return '<div class="detail-acts" style="flex-wrap:nowrap;margin-bottom:8px"><input data-i="' + i + '" data-f="name" type="text" value="' + esc(x.name) + '" placeholder="Item" aria-label="Item name" style="flex:1;min-width:0" autocomplete="off">' +
        '<label class="px">฿<input data-i="' + i + '" data-f="price" type="text" inputmode="decimal" value="' + esc(x.price || "") + '" placeholder="0" aria-label="Price" autocomplete="off"></label>' +
        (m.length > 1 ? '<button class="icon-btn" data-del="' + i + '" type="button" aria-label="Remove ' + esc(x.name) + '" style="background:none;color:var(--mute);height:50px"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>' : "") + "</div>";
    }).join("");
  }
  box.addEventListener("click", function (e) {
    var b = e.target.closest("[data-del]"); if (!b) return;
    var di = Number(b.getAttribute("data-del")), m = Menu.get();
    if (di >= m.length) draft = null; else { m.splice(di, 1); Menu.set(m); }
    draw();
  });
  var add = document.getElementById("menu-add");
  if (add) add.addEventListener("click", function () {
    draft = draft || { name: "", price: 0 }; draw();
    box.querySelector('[data-i="' + Menu.get().length + '"][data-f="name"]').focus();
  });
  box.addEventListener("change", function (e) {
    var i = e.target.getAttribute("data-i"); if (i === null) return;
    var m = Menu.get(), f = e.target.getAttribute("data-f");
    if (draft && Number(i) >= m.length) {
      if (f === "price") { var dp = parseFloat(e.target.value.replace(/,/g, "")); if (dp > 0) draft.price = dp; else e.target.value = ""; }
      else draft.name = e.target.value.trim();
      if (draft.name && draft.price > 0) { m.push(draft); Menu.set(m); draft = null; draw(); }
      return;
    }
    if (f === "price") { var p = parseFloat(e.target.value.replace(/,/g, "")); if (!(p > 0)) { e.target.value = m[i].price || ""; return; } m[i].price = p; }
    else { var n = e.target.value.trim(); if (!n) { e.target.value = m[i].name; return; } var was = m[i].name; m[i].name = n; if (was !== n) window.dispatchEvent(new CustomEvent("menu-rename", { detail: { from: was, to: n } })); }
    Menu.set(m);
  });
  draw();
})(window);
