// Vendor menu and the side map of sale details by ledger entry id. Neither touches the hash chain.
(function (root) {
  var MK = "menu.v1", SK = "sales.v1";
  var DEFAULT = [
    { name: "Pad krapow", price: 60, category: "Mains" }, { name: "Khao soi", price: 70, category: "Mains" }, { name: "Som tam", price: 45, category: "Mains" },
    { name: "Mango sticky rice", price: 80, category: "Sweets" }, { name: "Moo ping skewer", price: 15, category: "Mains" }, { name: "Thai iced tea", price: 35, category: "Drinks" }
  ];
  var CATS = ["Mains", "Drinks", "Sweets", "Sides", "Other"], OUT = "till.soldout";
  // Items saved before categories existed get one from their name.
  function guess(name) {
    var n = String(name || "").toLowerCase();
    if (/tea|coffee|juice|water|soda|cha |^cha|nam |drink|milk|cola|beer|smoothie|shake/.test(n)) return "Drinks";
    if (/sticky rice|mango|sweet|dessert|khanom|ice cream|cake|pudding|roti|bua loy|tub tim/.test(n)) return "Sweets";
    return "Mains";
  }
  var today = function () { return new Date().toDateString(); };
  function load(k, d) { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } }

  var Menu = {
    get: function () { var m = load(MK, null); return m && m.length ? m : DEFAULT.slice(); },
    set: function (m) { localStorage.setItem(MK, JSON.stringify(m)); root.dispatchEvent(new CustomEvent("menu-change")); },
    names: function () { return Menu.get().map(function (x) { return x.name; }).filter(Boolean); },
    price: function (name) { var x = Menu.get().filter(function (m) { return m.name === name; })[0]; return x ? Number(x.price) : null; },
    saved: function () { var m = load(MK, null); return !!(m && m.length); },
    cat: function (x) { return x.category || guess(x.name); },
    cats: function () { var seen = {}; Menu.get().forEach(function (x) { seen[Menu.cat(x)] = 1; }); return CATS.filter(function (c) { return seen[c]; }).concat(Object.keys(seen).filter(function (c) { return CATS.indexOf(c) < 0; })); },
    // Sold out lasts for today only.
    soldOut: function () { var s = load(OUT, {}); return s.day === today() ? s.names || [] : []; },
    toggleOut: function (name) {
      var l = Menu.soldOut(), i = l.indexOf(name);
      if (i < 0) l.push(name); else l.splice(i, 1);
      localStorage.setItem(OUT, JSON.stringify({ day: today(), names: l }));
      root.dispatchEvent(new CustomEvent("menu-change"));
      return i < 0;
    }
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
    var m = Menu.get().concat(draft ? [draft] : []), out = Menu.soldOut();
    box.innerHTML = m.map(function (x, i) {
      var c = Menu.cat(x), off = out.indexOf(x.name) >= 0, isDraft = draft && i === m.length - 1;
      return '<div class="me-row"><div class="detail-acts"><input data-i="' + i + '" data-f="name" type="text" value="' + esc(x.name) + '" placeholder="Item" aria-label="Item name" style="flex:1;min-width:0" autocomplete="off">' +
        '<label class="px">฿<input data-i="' + i + '" data-f="price" type="text" inputmode="decimal" value="' + esc(x.price || "") + '" placeholder="0" aria-label="Price" autocomplete="off"></label></div>' +
        '<div class="detail-acts me-sub"><select data-i="' + i + '" data-f="category" aria-label="Category">' + CATS.concat(CATS.indexOf(c) < 0 ? [c] : []).map(function (k) { return '<option' + (k === c ? " selected" : "") + ">" + esc(k) + "</option>"; }).join("") + "</select>" +
        (isDraft ? "" : '<button class="pill-act me-out" type="button" data-out="' + esc(x.name) + '" aria-pressed="' + off + '">' + (off ? "Sold out" : "In stock") + "</button>") +
        (m.length > 1 ? '<button class="icon-btn" data-del="' + i + '" type="button" aria-label="Remove ' + esc(x.name) + '" data-glyph="trash"></button>' : "") + "</div></div>";
    }).join("");
  }
  root.addEventListener("menu-change", function () { if (!box.contains(document.activeElement)) draw(); });
  box.addEventListener("click", function (e) {
    var o = e.target.closest("[data-out]"); if (o) { Menu.toggleOut(o.getAttribute("data-out")); draw(); return; }
    var b = e.target.closest("[data-del]"); if (!b) return;
    var di = Number(b.getAttribute("data-del")), m = Menu.get();
    if (di >= m.length) draft = null; else { m.splice(di, 1); Menu.set(m); }
    draw();
  });
  var add = document.getElementById("menu-add");
  if (add) add.addEventListener("click", function () {
    draft = draft || { name: "", price: 0, category: "Mains" }; draw();
    box.querySelector('[data-i="' + Menu.get().length + '"][data-f="name"]').focus();
  });
  box.addEventListener("change", function (e) {
    var i = e.target.getAttribute("data-i"); if (i === null) return;
    var m = Menu.get(), f = e.target.getAttribute("data-f");
    if (draft && Number(i) >= m.length) {
      if (f === "category") draft.category = e.target.value;
      else if (f === "price") { var dp = parseFloat(e.target.value.replace(/,/g, "")); if (dp > 0) draft.price = dp; else e.target.value = ""; }
      else draft.name = e.target.value.trim();
      if (draft.name && draft.price > 0) { m.push(draft); Menu.set(m); draft = null; draw(); }
      return;
    }
    if (f === "category") m[i].category = e.target.value;
    else if (f === "price") { var p = parseFloat(e.target.value.replace(/,/g, "")); if (!(p > 0)) { e.target.value = m[i].price || ""; return; } m[i].price = p; }
    else { var n = e.target.value.trim(); if (!n) { e.target.value = m[i].name; return; } var was = m[i].name; m[i].name = n; if (was !== n) window.dispatchEvent(new CustomEvent("menu-rename", { detail: { from: was, to: n } })); }
    Menu.set(m);
  });

  // Import from photo: the model reads the board, the vendor reviews every line, nothing is added unticked.
  var photo = document.getElementById("mi-photo"), mbox = document.getElementById("mi-box"), last = null, rows = [];
  var $m = function (id) { return document.getElementById(id); };
  function shrink(file) {
    return new Promise(function (ok, bad) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        var s = Math.min(1, 1600 / Math.max(img.width, img.height)), c = document.createElement("canvas");
        c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
        ok(c.toDataURL("image/jpeg", 0.85).split(",")[1]);
      };
      img.onerror = function () { URL.revokeObjectURL(url); bad(new Error("Could not open the photo")); };
      img.src = url;
    });
  }
  function state(t, retry) { $m("mi-state").textContent = t; $m("mi-state").hidden = !t; $m("mi-retry").hidden = !retry; }
  var norm = function (s) { return String(s || "").toLowerCase().replace(/\s+/g, " ").trim(); };
  function send() {
    mbox.hidden = false; $m("mi-list").innerHTML = ""; $m("mi-un").textContent = ""; $m("mi-acts").hidden = true;
    state("Reading the menu");
    mbox.scrollIntoView({ block: "start" });
    fetch("/api/read", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ kind: "menu", image: last, mediaType: "image/jpeg" }) })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || "Read failed"); return j; }); })
      .then(function (j) {
        var have = {}; if (Menu.saved()) Menu.get().forEach(function (x) { have[norm(x.name)] = 1; if (x.nameEn) have[norm(x.nameEn)] = 1; });
        var seen = {};
        rows = (j.items || []).map(function (x) {
          var dup = have[norm(x.name)] || (x.nameEn && have[norm(x.nameEn)]) || seen[norm(x.name)];
          seen[norm(x.name)] = 1;
          return { name: x.name, nameEn: x.nameEn || "", price: x.price, category: CATS.indexOf(x.category) >= 0 ? x.category : "Other", on: !dup, dup: !!dup };
        });
        if (!rows.length) { state("No priced items found in this photo.", true); return; }
        state(rows.length + " items read. Check each one.");
        $m("mi-un").textContent = j.unreadable && j.unreadable.length ? "No price read for: " + j.unreadable.join(", ") : "";
        drawRows();
      })
      .catch(function (e) { state("Could not read the menu. " + (e && e.message ? e.message : ""), true); });
  }
  function drawRows() {
    $m("mi-list").innerHTML = rows.map(function (x, i) {
      return '<div class="mi-row' + (x.on ? "" : " off") + '"><label class="mi-tick"><input type="checkbox" data-r="' + i + '" data-f="on"' + (x.on ? " checked" : "") + ' aria-label="Include ' + esc(x.name) + '"></label>' +
        '<div class="mi-fields"><div class="detail-acts"><input data-r="' + i + '" data-f="name" type="text" value="' + esc(x.name) + '" aria-label="Item name" style="flex:1;min-width:0" autocomplete="off">' +
        '<label class="px">฿<input data-r="' + i + '" data-f="price" type="text" inputmode="decimal" value="' + esc(x.price) + '" aria-label="Price" autocomplete="off"></label></div>' +
        '<div class="detail-acts me-sub"><select data-r="' + i + '" data-f="category" aria-label="Category">' + CATS.map(function (k) { return "<option" + (k === x.category ? " selected" : "") + ">" + k + "</option>"; }).join("") + "</select>" +
        (x.nameEn ? '<span class="mi-en">' + esc(x.nameEn) + "</span>" : "") + (x.dup ? '<span class="tag later">Already on menu</span>' : "") + "</div></div></div>";
    }).join("");
    count();
  }
  function count() {
    var n = rows.filter(function (x) { return x.on && x.name && x.price > 0; }).length;
    $m("mi-acts").hidden = false; $m("mi-add").disabled = !n;
    $m("mi-add").lastChild.textContent = "Add " + n + (n === 1 ? " item" : " items");
  }
  $m("mi-list") && $m("mi-list").addEventListener("change", function (e) {
    var i = e.target.getAttribute("data-r"); if (i === null) return;
    var x = rows[i], f = e.target.getAttribute("data-f");
    if (f === "on") { x.on = e.target.checked; e.target.closest(".mi-row").classList.toggle("off", !x.on); }
    else if (f === "price") { var p = parseFloat(e.target.value.replace(/,/g, "")); x.price = p > 0 ? p : 0; if (!(p > 0)) e.target.value = ""; }
    else if (f === "name") x.name = e.target.value.trim();
    else x.category = e.target.value;
    count();
  });
  if (photo) photo.addEventListener("change", function () {
    var f = photo.files && photo.files[0]; photo.value = ""; if (!f) return;
    if (location.hash !== "#more") location.hash = "#more";
    mbox.hidden = false; state("Reading the menu");
    shrink(f).then(function (b) { last = b; send(); }).catch(function (e) { state(e.message, false); });
  });
  if ($m("mi-retry")) $m("mi-retry").addEventListener("click", function () { if (last) send(); });
  if ($m("mi-cancel")) $m("mi-cancel").addEventListener("click", function () { rows = []; mbox.hidden = true; });
  if ($m("mi-add")) $m("mi-add").addEventListener("click", function () {
    var add = rows.filter(function (x) { return x.on && x.name && x.price > 0; }).map(function (x) {
      var o = { name: x.name, price: x.price, category: x.category }; if (x.nameEn && x.nameEn !== x.name) o.nameEn = x.nameEn; return o;
    });
    if (!add.length) return;
    var m = Menu.saved() ? Menu.get() : [], names = {};
    m.forEach(function (x) { names[norm(x.name)] = 1; });
    m = m.concat(add.filter(function (x) { if (names[norm(x.name)]) return false; names[norm(x.name)] = 1; return true; }));
    Menu.set(m); rows = []; mbox.hidden = true; draw();
    location.hash = "#till";
  });
  draw();
})(window);
