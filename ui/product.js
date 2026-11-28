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
        else if (r.confidence >= 0.8 || (r.confidence >= 0.6 && last === r.itemId)) emit("matched", r);
        else { last = r.confidence >= 0.6 ? r.itemId : null; emit("looking", r); }
        next(Math.max(0, EVERY - (Date.now() - t0)));
      }, function () { if (!stopped) { last = null; emit("unsure", NONE); next(EVERY * 2); } });
    }
    emit("looking", NONE);
    tick();
    return { stop: function () { stopped = true; clearTimeout(timer); } };
  }

  // Fallback when the server cannot answer: MobileCLIP S0 in the browser (text q8, vision fp32: the q8 vision tower gives noise), about 88 MB, loaded on first need.
  var CDN = "https://cdn.jsdelivr.net/npm/@xenova/transformers@2.17.2", MODEL = "Xenova/mobileclip_s0";
  var OTHER = ["a photo of an object", "a photo of a person", "a photo of a room", "a photo of a phone screen", "a photo of a hand"];
  var kit = null, texts = {};
  function norm(t) { var d = t.data, n = t.dims[t.dims.length - 1], out = []; for (var i = 0; i < d.length; i += n) { var v = Array.prototype.slice.call(d, i, i + n), s = Math.sqrt(v.reduce(function (a, x) { return a + x * x; }, 0)); out.push(v.map(function (x) { return x / s; })); } return out; }
  function load() {
    return kit || (kit = import(CDN).then(function (T) {
      return Promise.all([T.AutoTokenizer.from_pretrained(MODEL), T.CLIPTextModelWithProjection.from_pretrained(MODEL),
        T.AutoProcessor.from_pretrained(MODEL), T.CLIPVisionModelWithProjection.from_pretrained(MODEL, { quantized: false })])
        .then(function (p) { return { T: T, tok: p[0], text: p[1], proc: p[2], vision: p[3] }; });
    }).catch(function (e) { kit = null; throw e; }));
  }
  function local(c, m) {
    return load().then(function (k) {
      var labels = m.map(function (x) { return "a photo of " + (x.nameEn || x.name) + ", Thai food"; }).concat(OTHER), key = labels.join("|");
      var te = texts[key] || (texts[key] = k.text(k.tok(labels, { padding: "max_length", truncation: true })).then(function (o) { return norm(o.text_embeds); }));
      return Promise.all([te, k.T.RawImage.fromURL(c.toDataURL("image/jpeg", 0.9)).then(function (i) { return k.proc(i); }).then(function (i) { return k.vision(i); })]).then(function (r) {
        var img = norm(r[1].image_embeds)[0], z = r[0].map(function (t) { return 100 * t.reduce(function (a, x, i) { return a + x * img[i]; }, 0); });
        var mx = Math.max.apply(null, z), e = z.map(function (x) { return Math.exp(x - mx); }), s = e.reduce(function (a, x) { return a + x; }, 0);
        var top = z.indexOf(mx), p = e[top] / s;
        if (top >= m.length) return NONE;
        return { itemId: m[top].id, name: m[top].name, confidence: Math.round(p * 100) / 100, isProduct: true };
      });
    });
  }

  root.ProductMatch = { watch: watch, fromImage: fromImage, menuOf: menuOf, local: local };
})(window);
