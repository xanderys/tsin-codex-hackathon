/* Glyphs: one line family on a 24 grid, 1.75 stroke, round caps and joins, currentColor.
   <span data-glyph="name" data-glyph-size="24"></span> gets the SVG prepended; Glyph.svg(name, size) returns it. */
(function () {
  "use strict";
  var D = function (r) { return '<circle cx="' + r[0] + '" cy="' + r[1] + '" r="' + (r[2] || 1.1) + '" fill="currentColor" stroke="none"/>'; };
  var P = {
    till: '<rect x="4" y="4" width="7" height="7" rx="2"/><rect x="13" y="4" width="7" height="7" rx="2"/><rect x="4" y="13" width="7" height="7" rx="2"/><rect x="13" y="13" width="7" height="7" rx="2"/>',
    verify: '<path d="M4 8.5V6.5A2.5 2.5 0 0 1 6.5 4h2M15.5 4h2A2.5 2.5 0 0 1 20 6.5v2M20 15.5v2a2.5 2.5 0 0 1-2.5 2.5h-2M8.5 20h-2A2.5 2.5 0 0 1 4 17.5v-2"/><path d="M8.5 12.3l2.4 2.4 4.6-4.9"/>',
    ledger: '<path d="M5.5 18.5v-13A1.5 1.5 0 0 1 7 4h11.5v13.5H7a1.5 1.5 0 0 0-1.5 1.5A1.5 1.5 0 0 0 7 20.5h11.5"/><path d="M9 8h6M9 11h4"/>',
    more: '<circle cx="12" cy="12" r="8.5"/>' + D([8.2, 12]) + D([12, 12]) + D([15.8, 12]),
    cash: '<rect x="3" y="6.5" width="18" height="11" rx="2.2"/><circle cx="12" cy="12" r="2.6"/>' + D([6.5, 12, .9]) + D([17.5, 12, .9]),
    qr: '<rect x="4" y="4" width="6" height="6" rx="1.5"/><rect x="14" y="4" width="6" height="6" rx="1.5"/><rect x="4" y="14" width="6" height="6" rx="1.5"/><path d="M14 14h2.5v2.5H14zM17.5 17.5H20V20h-2.5zM20 14v1M14 20h1"/>',
    paid: '<circle cx="12" cy="12" r="8.5"/><path d="M8.3 12.2l2.5 2.5 4.9-5"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    tick: '<rect x="4" y="4" width="16" height="16" rx="4.5"/><path d="M8.5 12.2l2.4 2.4 4.6-4.8"/>',
    "close-day": '<path d="M3.5 18.5h17M7 18.5a5 5 0 0 1 10 0M12 5.5v3M5.9 10.6l1.6 1.4M18.1 10.6l-1.6 1.4M7 21h10"/>',
    cost: '<path d="M3.5 4.5h2.2l2 10a1.5 1.5 0 0 0 1.5 1.2h7.9a1.5 1.5 0 0 0 1.5-1.1L20.5 8H6.4"/><circle cx="9.5" cy="19.5" r="1.3"/><circle cx="17" cy="19.5" r="1.3"/>',
    statement: '<path d="M14 3.5H7.5A2 2 0 0 0 5.5 5.5v13a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2V8z"/><path d="M14 3.5V8h4.5M9 12.5h6M9 16h6"/>',
    record: '<rect x="5" y="5.5" width="14" height="15" rx="2.2"/><path d="M9.5 3.5h5a1 1 0 0 1 1 1v1.5a1 1 0 0 1-1 1h-5a1 1 0 0 1-1-1V4.5a1 1 0 0 1 1-1zM9 11.5h6M9 15h4"/>',
    share: '<path d="M12 3.5V15M8 7.5l4-4 4 4M8.5 10.5H7.5A2 2 0 0 0 5.5 12.5v6a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2v-6a2 2 0 0 0-2-2h-1"/>',
    explain: '<path d="M6.5 4h11A2.5 2.5 0 0 1 20 6.5v7a2.5 2.5 0 0 1-2.5 2.5H11l-4.5 4v-4A2.5 2.5 0 0 1 4 13.5v-7A2.5 2.5 0 0 1 6.5 4z"/><path d="M8 8.5h8M8 11.5h5"/>',
    loan: '<circle cx="12" cy="12" r="8.5"/><path d="M8.8 15.2l6.4-6.4"/><circle cx="9.2" cy="9.2" r="1.3"/><circle cx="14.8" cy="14.8" r="1.3"/>',
    debts: '<rect x="3" y="5.5" width="18" height="13" rx="2.5"/><path d="M3 10h18M7 14.5h3.5"/>',
    menu: '<path d="M7 3.5v5M11 3.5v5M7 8.5a2 2 0 0 0 4 0M9 10.5v10M16.5 20.5V3.5c-1.8 1.2-2.8 3.6-2.8 6.6 0 1.7.9 2.6 2.8 2.9"/>',
    reset: '<path d="M5 13a7 7 0 1 0 2.05-4.95L5 10M5 6v4h4"/>',
    back: '<path d="M14.5 5.5L8 12l6.5 6.5"/>',
    chevron: '<path d="M9.5 5.5L16 12l-6.5 6.5"/>',
    print: '<path d="M7 9V4.5h10V9M7 17H5.5A1.5 1.5 0 0 1 4 15.5v-5A1.5 1.5 0 0 1 5.5 9h13a1.5 1.5 0 0 1 1.5 1.5v5a1.5 1.5 0 0 1-1.5 1.5H17"/><rect x="7" y="14" width="10" height="6.5" rx="1"/>',
    slips: '<path d="M9 6.5V5.5A1.5 1.5 0 0 1 10.5 4h7A1.5 1.5 0 0 1 19 5.5v10a1.5 1.5 0 0 1-1.5 1.5H16.5"/><rect x="5" y="7" width="11.5" height="13.5" rx="1.5"/><path d="M8 11h5.5M8 14h5.5M8 17h3"/>',
    notes: '<path d="M19 14V5.5A1.5 1.5 0 0 0 17.5 4h-11A1.5 1.5 0 0 0 5 5.5v13A1.5 1.5 0 0 0 6.5 20H13zM19 14h-4.5a1.5 1.5 0 0 0-1.5 1.5V20M8.5 8.5h7M8.5 12h4"/>',
    add: '<path d="M12 5v14M5 12h14"/>',
    remove: '<path d="M5 12h14"/>',
    close: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
    edit: '<path d="M4.5 19.5l.9-4 10.2-10.2a2 2 0 0 1 2.8 0l.3.3a2 2 0 0 1 0 2.8L8.5 18.6z"/><path d="M13.8 7.1l3.1 3.1"/>',
    camera: '<path d="M4 8.5A1.5 1.5 0 0 1 5.5 7h2.3l1.4-2h5.6l1.4 2h2.3A1.5 1.5 0 0 1 20 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5z"/><circle cx="12" cy="12.8" r="3.3"/>',
    photo: '<rect x="3.5" y="5" width="17" height="14" rx="2.2"/><circle cx="9" cy="9.7" r="1.5"/><path d="M4 16.5l4.3-4.3 3.7 3.7 2.6-2.6 5.4 5.4"/>',
    bank: '<path d="M4 9.5L12 5l8 4.5zM6.5 12v5M10 12v5M14 12v5M17.5 12v5M4 19.5h16"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    person: '<circle cx="12" cy="8.5" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/>',
    pause: '<path d="M9 6v12M15 6v12"/>',
    stop: '<rect x="6.5" y="6.5" width="11" height="11" rx="2.2"/>',
    warning: '<path d="M10.3 4.7a2 2 0 0 1 3.4 0l7 12A2 2 0 0 1 19 19.7H5a2 2 0 0 1-1.7-3z"/><path d="M12 9.5v4"/>' + D([12, 16.6, 1]),
    lender: '<rect x="4" y="7" width="16" height="12.5" rx="2"/><path d="M9 7V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V7M4 12.5h16M11 12.5v1.5h2v-1.5"/>',
    send: '<path d="M20.5 3.5L10.2 13.8M20.5 3.5l-6.2 17-4.1-6.7-6.7-4.1z"/>',
    shield: '<path d="M12 3.5l7 2.6v5.3c0 4.4-2.9 8-7 9.1-4.1-1.1-7-4.7-7-9.1V6.1z"/>',
    calendar: '<rect x="4" y="5.5" width="16" height="14.5" rx="2.2"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/>',
    chart: '<path d="M6 19.5v-6M12 19.5v-14M18 19.5v-9"/>',
    receipt: '<path d="M6 3.5h12v17l-2-1.3-2 1.3-2-1.3-2 1.3-2-1.3-2 1.3z"/><path d="M9 8h6M9 11.5h6M9 15h3.5"/>',
    tag: '<path d="M3.5 12.4V5A1.5 1.5 0 0 1 5 3.5h7.4a1.5 1.5 0 0 1 1.1.4l6.6 6.6a1.5 1.5 0 0 1 0 2.1l-7.6 7.6a1.5 1.5 0 0 1-2.1 0l-6.5-6.6a1.5 1.5 0 0 1-.4-1.2z"/><circle cx="8" cy="8" r="1.3"/>',
    phone: '<rect x="7" y="3" width="10" height="18" rx="2.5"/><path d="M10.5 18h3"/>',
    dish: '<path d="M3.5 11.5h17a8.5 7.5 0 0 1-17 0zM9 20.5h6M9.5 4c-.9 1 .9 2 0 3.5M14.5 4c-.9 1 .9 2 0 3.5"/>',
    info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5"/>' + D([12, 7.9, 1]),
    lock: '<rect x="5.5" y="10.5" width="13" height="10" rx="2.2"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/>',
    link: '<path d="M10.2 13.8a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M13.8 10.2a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
    download: '<path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 19.5h14"/>',
    trash: '<path d="M4.5 7h15M9.5 7V5a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v2M6.5 7l.9 12a1.5 1.5 0 0 0 1.5 1.4h6.2a1.5 1.5 0 0 0 1.5-1.4l.9-12M10 11v5.5M14 11v5.5"/>',
    search: '<circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5 5"/>'
  };

  function svg(name, size) {
    var body = P[name];
    if (!body) return "";
    var s = Number(size) || 20;
    return '<svg class="glyph" data-g="' + name + '" viewBox="0 0 24 24" width="' + s + '" height="' + s + '" aria-hidden="true" focusable="false" ' +
      'style="width:' + s + 'px;height:' + s + 'px;fill:none;stroke:currentColor;stroke-width:1.75;stroke-linecap:round;stroke-linejoin:round;flex:none">' + body + "</svg>";
  }

  function fill(el) {
    var name = el.getAttribute("data-glyph");
    var have = el.firstElementChild;
    if (have && have.classList && have.classList.contains("glyph")) {
      if (have.getAttribute("data-g") === name) return;
      have.remove();
    }
    var html = svg(name, el.getAttribute("data-glyph-size"));
    if (html) el.insertAdjacentHTML("afterbegin", html);
  }

  function scan(root) {
    if (!root || root.nodeType !== 1) return;
    if (root.hasAttribute("data-glyph")) fill(root);
    var list = root.querySelectorAll("[data-glyph]");
    for (var i = 0; i < list.length; i++) fill(list[i]);
  }

  /* Edge refraction for glass.css: Chromium only, where backdrop-filter takes an SVG filter. */
  function refract() {
    if (!/Chrome\//.test(navigator.userAgent) || /iPhone|iPad/.test(navigator.userAgent)) return;
    if (matchMedia("(prefers-reduced-transparency: reduce)").matches || document.getElementById("lg-defs")) return;
    document.body.insertAdjacentHTML("beforeend", '<svg id="lg-defs" width="0" height="0" style="position:absolute" aria-hidden="true"><filter id="lg-refract" x="0" y="0" width="100%" height="100%">' +
      '<feTurbulence type="fractalNoise" baseFrequency="0.008 0.02" numOctaves="1" seed="4" result="n"/>' +
      '<feDisplacementMap in="SourceGraphic" in2="n" scale="18" xChannelSelector="R" yChannelSelector="G"/></filter></svg>');
    document.documentElement.classList.add("lg-refract");
  }

  function start() {
    refract();
    scan(document.body);
    new MutationObserver(function (muts) {
      for (var i = 0; i < muts.length; i++) {
        var m = muts[i];
        if (m.type === "attributes") { fill(m.target); continue; }
        for (var j = 0; j < m.addedNodes.length; j++) scan(m.addedNodes[j]);
        if (m.target.nodeType === 1 && m.target.hasAttribute("data-glyph")) fill(m.target);
      }
    }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-glyph", "data-glyph-size"] });
  }

  window.Glyph = { svg: svg, names: Object.keys(P), fill: scan };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
