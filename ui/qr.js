// PromptPay (EMVCo merchant-presented) QR check. Dependency-free: works in the browser (window.PromptPay) and in node (require).
(function (root) {
  // CRC-16/CCITT-FALSE: poly 0x1021, init 0xFFFF, no reflection, no final xor.
  function crc16(str) {
    var crc = 0xFFFF;
    for (var i = 0; i < str.length; i++) {
      crc ^= (str.charCodeAt(i) & 0xFF) << 8;
      for (var b = 0; b < 8; b++) crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) & 0xFFFF : (crc << 1) & 0xFFFF;
    }
    return crc.toString(16).toUpperCase().padStart(4, "0");
  }

  // Reads tag(2) length(2) value. Returns { ok, items:[{tag,value}], error }.
  function tlv(str) {
    var items = [], i = 0;
    while (i < str.length) {
      if (i + 4 > str.length) return { ok: false, items: items, error: "Truncated header at position " + i };
      var tag = str.slice(i, i + 2), lenS = str.slice(i + 2, i + 4);
      if (!/^\d{2}$/.test(tag) || !/^\d{2}$/.test(lenS)) return { ok: false, items: items, error: "Bad tag or length at position " + i };
      var len = parseInt(lenS, 10), value = str.slice(i + 4, i + 4 + len);
      if (value.length < len) return { ok: false, items: items, error: "Tag " + tag + " is shorter than its length" };
      items.push({ tag: tag, value: value });
      i += 4 + len;
    }
    return { ok: true, items: items };
  }

  function get(items, tag) { for (var i = 0; i < items.length; i++) if (items[i].tag === tag) return items[i].value; return null; }

  var CURRENCY = { "764": "THB" };

  function parse(input) {
    var s = String(input || "").replace(/\s+/g, "");
    var out = { valid: false, errors: [] };
    if (!s) { out.errors.push("Empty input"); return out; }
    var t = tlv(s);
    if (!t.ok) out.errors.push(t.error);
    var items = t.items;

    // Checksum: CRC over everything up to and including "6304".
    var idx = s.lastIndexOf("6304");
    if (idx < 0 || s.length !== idx + 8) { out.crcPass = false; out.errors.push("No CRC tag 63 at the end"); }
    else {
      out.crcGiven = s.slice(idx + 4).toUpperCase();
      out.crcExpected = crc16(s.slice(0, idx + 4));
      out.crcPass = out.crcGiven === out.crcExpected;
      if (!out.crcPass) out.errors.push("Checksum mismatch: expected " + out.crcExpected);
    }

    out.format = get(items, "00");
    out.initiation = get(items, "01") === "12" ? "dynamic (one payment)" : get(items, "01") === "11" ? "static (reusable)" : get(items, "01");
    var cur = get(items, "53"); out.currency = cur ? (CURRENCY[cur] || cur) : null;
    var amt = get(items, "54"); out.amount = amt !== null ? parseFloat(amt) : null;
    out.country = get(items, "58");
    out.merchantName = get(items, "59");

    var acct = get(items, "29");
    if (acct === null) out.errors.push("No PromptPay account tag (29)");
    else {
      var sub = tlv(acct).items;
      out.aid = get(sub, "00");
      if (out.aid !== "A000000677010111") out.errors.push("Not a PromptPay credit transfer AID");
      var mobile = get(sub, "01"), nid = get(sub, "02"), ew = get(sub, "03");
      if (mobile !== null) { out.payeeType = "Mobile number"; out.payeeId = mobile.replace(/^0066/, "0").replace(/^66/, "0"); }
      else if (nid !== null) { out.payeeType = nid.length === 13 ? "National ID or tax ID" : "ID (" + nid.length + " digits)"; out.payeeId = nid; }
      else if (ew !== null) { out.payeeType = "E-wallet ID"; out.payeeId = ew; }
      else out.errors.push("No payee in tag 29");
    }
    if (out.country && out.country !== "TH") out.errors.push("Country is " + out.country + ", not TH");
    if (out.currency && out.currency !== "THB") out.errors.push("Currency is " + out.currency + ", not THB");
    out.valid = out.crcPass === true && out.errors.length === 0;
    return out;
  }

  var api = { crc16: crc16, tlv: tlv, parse: parse, TEST_VECTOR: "00020101021229370016A000000677010111011300668123456785802TH53037645406100.006304BB8A" };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.PromptPay = api;
})(this);
