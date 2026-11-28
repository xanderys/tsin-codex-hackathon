// Recognises which of the stall's menu items the camera shows. A match is a suggestion; the vendor can change it.
(function (root) {
  var SIZE = 384, EVERY = 1200, SURE = 0.7;

  function menuOf(menu) {
    var m = menu || (root.Menu && root.Menu.get()) || [];
    return m.filter(function (x) { return x && x.name; }).map(function (x) {
      return { id: x.id != null ? x.id : x.name, name: x.name, nameEn: x.nameEn || null };
    });
  }

  function canvasOf(src) {
    var w = src.videoWidth || src.naturalWidth || src.width, h = src.videoHeight || src.naturalHeight || src.height;
    if (!w || !h) return null;
    var s = Math.min(1, SIZE / Math.max(w, h)), c = document.createElement("canvas");
    c.width = Math.round(w * s); c.height = Math.round(h * s);
    c.getContext("2d").drawImage(src, 0, 0, c.width, c.height);
    return c;
  }

  function toCanvas(x) {
    if (x instanceof Blob) {
      return new Promise(function (resolve, reject) {
        var url = URL.createObjectURL(x), img = new Image();
        img.onload = function () { var c = canvasOf(img); URL.revokeObjectURL(url); resolve(c); };
        img.onerror = function () { URL.revokeObjectURL(url); reject(new Error("Could not open the photo")); };
        img.src = url;
      });
    }
    return Promise.resolve(canvasOf(x));
  }

  var NONE = { itemId: null, name: null, confidence: 0, isProduct: false };

  function viaServer(c, menu) {
    var body = { kind: "product", image: c.toDataURL("image/jpeg", 0.8).split(",")[1], mediaType: "image/jpeg", menu: menu };
    return fetch("/api/read", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || "Read failed"); return j; }); });
  }

  function fromImage(x, menu) {
    var m = menuOf(menu);
    if (!m.length) return Promise.resolve(NONE);
    return toCanvas(x).then(function (c) {
      if (!c) return NONE;
      return viaServer(c, m).catch(function (e) {
        if (root.ProductMatch.local) return root.ProductMatch.local(c, m);
        throw e;
      });
    });
  }

  function watch(video, opts) {
    opts = opts || {};
    var on = opts.onUpdate || function () {}, stopped = false, timer = null, last = null;
    function emit(phase, r) { on({ phase: phase, itemId: r.itemId, name: r.name, confidence: r.confidence }); }
    function next(ms) { if (!stopped) timer = setTimeout(tick, ms); }
    function tick() {
      if (stopped) return;
      if (document.hidden || !(video.readyState >= 2)) return next(300);
      var c = canvasOf(video), t0 = Date.now();
      if (!c) return next(300);
      fromImage(c, opts.menu).then(function (r) {
        if (stopped) return;
        if (r.itemId == null || !r.isProduct) { last = null; emit("unsure", NONE); }
        else if (r.confidence >= SURE && last === r.itemId) emit("matched", r);
        else { last = r.confidence >= SURE ? r.itemId : null; emit("looking", r); }
        next(Math.max(0, EVERY - (Date.now() - t0)));
      }, function () { if (!stopped) { last = null; emit("unsure", NONE); next(EVERY * 2); } });
    }
    emit("looking", NONE);
    tick();
    return { stop: function () { stopped = true; clearTimeout(timer); } };
  }

  root.ProductMatch = { watch: watch, fromImage: fromImage, menuOf: menuOf };
})(window);
