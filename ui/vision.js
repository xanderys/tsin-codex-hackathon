// Reads photos through the local server. Nothing here saves anything.
(function (root) {
  function shrink(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        var s = Math.min(1, 1280 / Math.max(img.width, img.height)), c = document.createElement("canvas");
        c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        resolve(c.toDataURL("image/jpeg", 0.85).split(",")[1]);
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error("Could not open the photo")); };
      img.src = url;
    });
  }

  function read(kind, file, extra) {
    return shrink(file).then(function (b64) {
      var body = Object.assign({ kind: kind, image: b64, mediaType: "image/jpeg" }, extra || {});
      return fetch("/api/read", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    }).then(function (r) {
      return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || "Read failed"); return j; });
    });
  }

  function checkSlip(file, expectedAmount) {
    return read("slip", file).then(function (r) {
      return { read: r, amountMatches: r.amount != null && Math.abs(Number(r.amount) - Number(expectedAmount)) < 0.005 };
    });
  }

  root.Vision = { read: read, checkSlip: checkSlip };
})(window);
