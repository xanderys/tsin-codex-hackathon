// PromptPay transfer slip mini-QR (EMVCo TLV). Browser (window.Slip) and node (require).
(function (root) {
  var PP = root.PromptPay || (typeof require !== "undefined" ? require("./qr.js") : null);
  var BANKS = { "002": "Bangkok Bank", "004": "Kasikornbank", "006": "Krungthai", "011": "TTB", "014": "SCB", "025": "Krungsri", "030": "GSB" };

  function get(items, tag) { for (var i = 0; i < items.length; i++) if (items[i].tag === tag) return items[i].value; return null; }

  function parse(input) {
    var s = String(input || "").replace(/\s+/g, "");
    var out = { ok: false, slip: false, crcPass: false, errors: [] };
    var t = PP.tlv(s);
    if (!s || !t.ok) { out.errors.push("Not a slip QR"); return out; }
    var head = get(t.items, "00");
    var sub = head === null ? null : PP.tlv(head);
    if (!sub || !sub.ok || get(sub.items, "00") !== "000001") { out.errors.push("Not a slip QR"); return out; }
    out.slip = true;
    out.bank = get(sub.items, "01");
    out.bankName = BANKS[out.bank] || null;
    out.ref = get(sub.items, "02");
    out.country = get(t.items, "51");
    var idx = s.lastIndexOf("9104");
    if (idx < 0 || s.length !== idx + 8) out.errors.push("No checksum");
    else {
      out.crcGiven = s.slice(idx + 4).toUpperCase();
      out.crcExpected = PP.crc16(s.slice(0, idx + 4));
      out.crcPass = out.crcGiven === out.crcExpected;
      if (!out.crcPass) out.errors.push("Checksum fails");
    }
    if (!out.bank || !/^\d{3}$/.test(out.bank)) out.errors.push("No bank code");
    if (!out.ref) out.errors.push("No reference");
    if (out.country !== "TH") out.errors.push("Country is not TH");
    out.ok = out.errors.length === 0;
    return out;
  }

  // Builds a slip string with a correct checksum. Used by the demo page.
  function build(bank, ref) {
    var h = "0006000001" + "0103" + bank + "02" + String(ref.length).padStart(2, "0") + ref;
    var s = "00" + String(h.length).padStart(2, "0") + h + "5102TH9104";
    return s + PP.crc16(s);
  }

  var api = { parse: parse, build: build, BANKS: BANKS, TEST_VECTOR: "004000060000010103002021900021231231212000115102TH91049C30" };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.Slip = api;
})(this);
