#!/usr/bin/env python3
"""Serves ui/ and POST /api/read (slip or receipt image to JSON via Claude)."""
import json, os, re, sys, urllib.request, urllib.error
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

ROOT = os.path.dirname(os.path.abspath(__file__))
MODEL = "claude-sonnet-5-5"

SLIP_TELLS = ("status (\"completed\" if the screen says the transfer succeeded, \"scheduled\" for a scheduled or "
              "future-dated transfer, \"pending\" if still processing, else \"unknown\"), layoutLooksLikeBank (true if it looks "
              "like a genuine banking app slip, false if it looks retyped, edited or mocked up, null if unsure)")

PROMPTS = {
    "slip": ("This is a bank transfer slip. Return only a JSON object with keys: "
             "amount (number), currency, date (YYYY-MM-DD), time (HH:MM), senderName, "
             "receiverName, bankName (the sending bank shown), reference (exactly as printed), "
             "%s. Use null for any field you cannot read "
             "clearly. Never guess.") % SLIP_TELLS,
    "receipt": ("This is a purchase receipt. Return only a JSON object with keys: "
                "merchant, date (YYYY-MM-DD), total (number), currency, "
                "items (array of {name, qty, price}). Use null for any field you cannot read "
                "clearly, and [] if no items are legible. Never guess."),
    "note": ("This is a handwritten note or chat screenshot of an informal loan, in Thai or English. "
             "Return only a JSON object with keys: principal (number, amount lent), repayment (number, each payment), "
             "repaymentEvery ('day', 'week' or 'month'), periods (number of payments), upfrontFee (number, amount "
             "deducted or paid at the start), lender (name), raw (the text you read, verbatim). Use null for any field "
             "you cannot read clearly. Never guess or calculate."),
}

EXPLAIN = ("A street-food stall's payments were flagged. Write at most two plain sentences for a lender, saying why these "
           "payments look unlike this stall's normal trade. Use only the facts below, add none, and make no accusation of "
           "fraud. Write in British English. Return only the text.\n\nFlags:\n%s")

SALE = ("This photo shows a customer's phone with a bank transfer slip, next to the product a street-food "
        "vendor sold. Return only a JSON object: {\"slip\": {amount (number), date (YYYY-MM-DD), time (HH:MM), "
        "senderName, receiverName, bankName, reference, " + SLIP_TELLS + "}, \"item\": {name, confidence (0 to 1)}}. "
        "item.name must be exactly one of these menu names, or null if none clearly matches: %s. "
        "Use null for any field you cannot read clearly. Never guess.")


def api_key():
    k = os.environ.get("ANTHROPIC_API_KEY")
    if k:
        return k.strip()
    try:
        for line in open(os.path.join(ROOT, ".env")):
            m = re.match(r"\s*(?:export\s+)?ANTHROPIC_API_KEY\s*=\s*(.*)", line)
            if m:
                return m.group(1).strip().strip("'\"")
    except OSError:
        pass
    return None


def call(content, max_tokens=1500):
    body = {"model": MODEL, "max_tokens": max_tokens, "output_config": {"effort": "low"},
            "messages": [{"role": "user", "content": content}]}
    req = urllib.request.Request("https://api.anthropic.com/v1/messages", json.dumps(body).encode(), {
        "x-api-key": api_key(), "anthropic-version": "2023-06-01", "content-type": "application/json"})
    with urllib.request.urlopen(req, timeout=60) as r:
        msg = json.load(r)
    return "".join(b.get("text", "") for b in msg.get("content", []) if b.get("type") == "text")


def explain(flags):
    lines = "\n".join("- %s: %s" % (f.get("rule"), f.get("detail")) for f in flags)
    return {"text": call([{"type": "text", "text": EXPLAIN % lines}], 300).strip()}


def valid_flags(f):
    return isinstance(f, list) and f and all(isinstance(x, dict) and isinstance(x.get("rule"), str) and isinstance(x.get("detail"), str) for x in f)


ASK = ("You are the bookkeeper for a street-food stall in Thailand. The owner asks about their own trade. The facts in "
       "the last message were computed by the app from the stall's ledger; they are all you know. Rules: answer only from "
       "the facts. Quote figures exactly as given, in baht written like ฿1,250. Do no arithmetic: use only numbers that "
       "appear in the facts. If the record cannot answer, say so plainly and say what it does show. End with one practical "
       "thing the owner could try tomorrow at the stall. Under 60 words. Plain words a vendor would use, no finance jargon, "
       "no headings, no lists, no dashes. Never state tax, legal or lending advice as fact. Reply in the language of the "
       "question; British spelling for English. Return only a JSON object: {\"answer\": string, \"figures\": [up to 4 of "
       "{\"label\": a few words, \"value\": one figure from the facts that the answer rests on}], \"followups\": [2 or 3 short "
       "next questions the owner might ask, each answerable from the facts]}.")


def _nums(x, out):
    if isinstance(x, bool):
        return
    if isinstance(x, (int, float)):
        out.add(round(abs(float(x)), 2))
    elif isinstance(x, str):
        for m in re.findall(r"\d+(?:\.\d+)?", x.replace(",", "")):
            out.add(round(float(m), 2))
    elif isinstance(x, dict):
        for k, v in x.items():
            _nums(k, out)
            _nums(v, out)
    elif isinstance(x, list):
        for v in x:
            _nums(v, out)


def valid_ask(d):
    q, f, h = d.get("question"), d.get("facts"), d.get("history", [])
    return (isinstance(q, str) and 0 < len(q.strip()) <= 300 and isinstance(f, dict) and len(json.dumps(f)) <= 30000
            and isinstance(h, list))


def ask(question, facts, history=None):
    """The model words an answer from facts the app computed. Figures not found in the facts are dropped."""
    msgs = []
    for t in (history or [])[-3:]:
        if isinstance(t, dict) and isinstance(t.get("q"), str) and isinstance(t.get("a"), str):
            msgs += [{"role": "user", "content": t["q"][:300]}, {"role": "assistant", "content": t["a"][:800]}]
    msgs.append({"role": "user", "content": "Facts:\n%s\n\nQuestion: %s" % (
        json.dumps(facts, ensure_ascii=False, separators=(",", ":")), question.strip())})
    body = {"model": MODEL, "max_tokens": 700, "output_config": {"effort": "low"}, "system": ASK, "messages": msgs}
    req = urllib.request.Request("https://api.anthropic.com/v1/messages", json.dumps(body).encode(), {
        "x-api-key": api_key(), "anthropic-version": "2023-06-01", "content-type": "application/json"})
    with urllib.request.urlopen(req, timeout=50) as r:
        msg = json.load(r)
    text = "".join(b.get("text", "") for b in msg.get("content", []) if b.get("type") == "text")
    m = re.search(r"\{.*\}", text, re.S)
    if not m:
        raise ValueError("No JSON in model reply")
    out = json.loads(m.group(0))
    answer = out.get("answer")
    if not isinstance(answer, str) or not answer.strip():
        raise ValueError("No answer in model reply")
    known, figures = set(), []
    _nums(facts, known)
    for g in out.get("figures") if isinstance(out.get("figures"), list) else []:
        if not isinstance(g, dict) or isinstance(g.get("value"), bool) or not isinstance(g.get("value"), (str, int, float)):
            continue
        label, value, found = str(g.get("label") or "").strip()[:40], str(g["value"]).strip()[:40], set()
        _nums(value, found)
        if label and value and found <= known:
            figures.append({"label": label, "value": value})
    ups = [u.strip()[:80] for u in out.get("followups") if isinstance(u, str) and u.strip()] if isinstance(out.get("followups"), list) else []
    return {"answer": answer.strip()[:700], "figures": figures[:4], "followups": ups[:3]}


def tells(src, out):
    """Adds status and layoutLooksLikeBank to a slip read, with anything unexpected as unknown or null."""
    st, lk = src.get("status"), src.get("layoutLooksLikeBank")
    out["status"] = st if st in ("completed", "scheduled", "pending") else "unknown"
    out["layoutLooksLikeBank"] = lk if isinstance(lk, bool) else None
    return out


def read_image(kind, image, media, menu=None):
    body = {
        "model": MODEL, "max_tokens": 1500,
        "output_config": {"effort": "low"},
        "messages": [{"role": "user", "content": [
            {"type": "image", "source": {"type": "base64", "media_type": media, "data": image}},
            {"type": "text", "text": SALE % json.dumps(menu) if kind == "sale" else PROMPTS[kind]}]}],
    }
    req = urllib.request.Request("https://api.anthropic.com/v1/messages", json.dumps(body).encode(), {
        "x-api-key": api_key(), "anthropic-version": "2023-06-01", "content-type": "application/json"})
    with urllib.request.urlopen(req, timeout=60) as r:
        msg = json.load(r)
    text = "".join(b.get("text", "") for b in msg.get("content", []) if b.get("type") == "text")
    m = re.search(r"\{.*\}", text, re.S)
    if not m:
        raise ValueError("No JSON in model reply")
    out = json.loads(m.group(0))
    if kind == "note":
        num = lambda v: v if isinstance(v, (int, float)) and not isinstance(v, bool) else None
        every = out.get("repaymentEvery")
        out = {"principal": num(out.get("principal")), "repayment": num(out.get("repayment")),
               "repaymentEvery": every if every in ("day", "week", "month") else None,
               "periods": num(out.get("periods")), "upfrontFee": num(out.get("upfrontFee")),
               "lender": out.get("lender") if isinstance(out.get("lender"), str) else None,
               "raw": out.get("raw") if isinstance(out.get("raw"), str) else None}
    if kind == "slip":
        out = tells(out, out)
    if kind == "sale":
        slip, item = out.get("slip") or {}, out.get("item") or {}
        ok = item.get("name") in menu
        out = {"slip": tells(slip, {k: slip.get(k) for k in ("amount", "date", "time", "senderName", "receiverName", "bankName", "reference")}),
               "item": {"name": item["name"] if ok else None, "confidence": item.get("confidence") if ok else None}}
    return out


FORENSIC = ("This image should be a Thai mobile banking transfer slip%s. Judge only how it looks. Return only a JSON object: "
            "{\"date\": the transfer date as printed, converted to Gregorian YYYY-MM-DD, or null; \"time\": HH:MM 24-hour as printed, or null; "
            "\"templateMatch\": 0 to 1, how closely it matches that bank app's real slip (logo, colours, fonts, field order, "
            "Thai and English labels), 0.5 if you cannot tell; \"flags\": [{\"id\", \"field\", \"detail\", \"severity\"}]}. "
            "id is one of: not_a_slip (not a transfer slip at all), template_mismatch (unlike that bank's slip), font_mismatch "
            "(fonts, weights or digit shapes differ between fields), pasted_text (a patch, halo, different background, blur or "
            "shifted baseline around some text), ai_generated (melted logo, impossible glyphs, smeared or warped text), "
            "garbled_text (Thai or English that is not real words), data_inconsistent (date format, reference length or "
            "format wrong for that bank, wrong account masking, figures that disagree). field is amount, name, date, "
            "reference, account, logo or null. detail is under 15 words. severity is amber or red. Report only what you can "
            "see. In a photo of a phone screen, glare, moire, blur and skew are not signs of editing. With nothing wrong, "
            "flags is []. Never put double quotes inside a string value.")
FORENSIC_IDS = ("not_a_slip", "template_mismatch", "font_mismatch", "pasted_text", "ai_generated", "garbled_text", "data_inconsistent")
FORENSIC_FIELDS = ("amount", "name", "date", "reference", "account", "logo")


def forensic(image, media, bank=None):
    """The model observes the slip's look; the browser sets the verdict (ui/forensics.js)."""
    hint = " from %s" % re.sub(r"[^\w .&-]", "", bank)[:40] if isinstance(bank, str) and bank.strip() else ""
    text = call([{"type": "image", "source": {"type": "base64", "media_type": media, "data": image}},
                 {"type": "text", "text": FORENSIC % hint}], max_tokens=500)
    m = re.search(r"\{.*\}", text, re.S)
    if not m:
        raise ValueError("No JSON in model reply")
    try:
        out = json.loads(m.group(0))
    except ValueError:  # quotes inside a detail: keep the fields that can still be read
        g = lambda k, pat: (re.search(r'"%s"\s*:\s*%s' % (k, pat), text) or [None, None])[1]
        out = {"templateMatch": float(g("templateMatch", r"([\d.]+)") or 0.5), "date": g("date", r'"([\d-]+)"'),
               "time": g("time", r'"([\d:]+)"'), "flags": [{"id": i} for i in re.findall(r'"id"\s*:\s*"(\w+)"', text)]}
    tm = out.get("templateMatch")
    tm = min(1.0, max(0.0, float(tm))) if isinstance(tm, (int, float)) and not isinstance(tm, bool) else None
    flags = []
    for f in out.get("flags") if isinstance(out.get("flags"), list) else []:
        if isinstance(f, dict) and f.get("id") in FORENSIC_IDS:
            flags.append({"id": f["id"], "field": f.get("field") if f.get("field") in FORENSIC_FIELDS else None,
                          "detail": f.get("detail")[:120] if isinstance(f.get("detail"), str) else "",
                          "severity": "red" if f.get("severity") == "red" else "amber"})
    dt, hm = out.get("date"), out.get("time")
    return {"templateMatch": tm, "flags": flags[:8],
            "date": dt if isinstance(dt, str) and re.match(r"^\d{4}-\d{2}-\d{2}$", dt) else None,
            "time": hm if isinstance(hm, str) and re.match(r"^\d{2}:\d{2}$", hm) else None}


# EasySlip v2 (https://document.easyslip.com/en/v2/verify/bank/payload), fields relied on:
# request  POST {base}/verify/bank, Authorization: Bearer <key>, JSON {payload, matchAmount?, checkDuplicate}
# success  {success:true, data:{isDuplicate, amountInSlip?, isAmountMatched?,
#           rawSlip:{transRef, date, amount:{amount}, sender:{bank:{name,short}, account:{name:{th,en}}},
#           receiver:{bank:{name,short}, account:{name:{th,en}, bank:{account}}}}}}
# error    {success:false, error:{code, message}}; codes VALIDATION_ERROR (400), SLIP_NOT_FOUND (404),
#          SLIP_PENDING (404, Bangkok Bank, about 5 minutes). Quota and auth codes are undocumented,
#          so 401, 402, 403 and 429 are treated as quota or key trouble.
# amountInSlip, isAmountMatched and receiver name.en appear in the types only, so each has a fallback.
def env_value(name):
    v = os.environ.get(name)
    if v:
        return v.strip()
    try:
        for line in open(os.path.join(ROOT, ".env")):
            m = re.match(r"\s*(?:export\s+)?%s\s*=\s*(.*)" % name, line)
            if m:
                return m.group(1).strip().strip("'\"") or None
    except OSError:
        pass
    return None


def _name(acc):
    n = (acc or {}).get("name") or {}
    return n.get("en") or n.get("th")


def _bank(b):
    b = b or {}
    return b.get("short") or b.get("name")


def confirm(d):
    """Returns (status, body). 501 {source: none} when EASYSLIP_API_KEY is unset."""
    key = env_value("EASYSLIP_API_KEY")
    if not key:
        return 501, {"source": "none"}
    payload = d.get("payload")
    if not isinstance(payload, str) or not 1 <= len(payload) <= 128:
        return 400, {"source": "easyslip", "found": False, "reason": "invalid payload"}
    amount = d.get("amount")
    amount = amount if isinstance(amount, (int, float)) and not isinstance(amount, bool) else None
    body = {"payload": payload, "checkDuplicate": True}
    if amount is not None:
        body["matchAmount"] = amount
    base = (env_value("EASYSLIP_BASE") or "https://api.easyslip.com/v2").rstrip("/")
    req = urllib.request.Request(base + "/verify/bank", json.dumps(body).encode(), {
        "Authorization": "Bearer " + key, "Content-Type": "application/json"})
    blank = {"source": "easyslip", "found": False, "amount": None, "amountMatches": None, "duplicate": False,
             "date": None, "senderName": None, "senderBank": None, "receiverName": None,
             "receiverAccountMasked": None, "receiverBank": None, "ref": None, "pending": False}
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            res = json.load(r)
    except urllib.error.HTTPError as e:
        try:
            code = (json.load(e).get("error") or {}).get("code")
        except Exception:
            code = None
        out = dict(blank)
        if code == "SLIP_PENDING":
            out.update(pending=True, reason="pending")
        elif code == "SLIP_NOT_FOUND":
            out["reason"] = "not found"
        elif code == "VALIDATION_ERROR" or e.code == 400:
            out["reason"] = "invalid payload"
        elif e.code in (401, 402, 403, 429):
            out["reason"] = "quota"
        else:
            out["reason"] = "unavailable"
        return 200, out
    except Exception:
        return 200, dict(blank, reason="unavailable")
    data = res.get("data") or {}
    raw = data.get("rawSlip") or {}
    paid = data.get("amountInSlip")
    if paid is None:
        paid = (raw.get("amount") or {}).get("amount")
    matches = data.get("isAmountMatched")
    if matches is None and amount is not None and isinstance(paid, (int, float)):
        matches = abs(paid - amount) <= 0.004
    snd, rcv = raw.get("sender") or {}, raw.get("receiver") or {}
    return 200, dict(blank, found=bool(res.get("success")), amount=paid, amountMatches=matches,
                     duplicate=bool(data.get("isDuplicate")), date=raw.get("date"),
                     senderName=_name(snd.get("account")), senderBank=_bank(snd.get("bank")),
                     receiverName=_name(rcv.get("account")),
                     receiverAccountMasked=((rcv.get("account") or {}).get("bank") or {}).get("account"),
                     receiverBank=_bank(rcv.get("bank")), ref=raw.get("transRef"))


MENU = ("This is a photo of a food stall's menu board or printed menu, in Thai, English or both. Return only a JSON object: "
        "{\"items\": [{\"name\", \"nameEn\", \"price\", \"category\"}], \"currency\", \"unreadable\": [names]}. "
        "Read every dish with its price. Keep name exactly as printed; when the name is in Thai also give a short English "
        "name in nameEn, otherwise nameEn is null. price is a number in baht. Where an item has sizes or options, make one "
        "item per priced option, for example \"Iced tea, large\". Skip headings, phone numbers and promotions. category is "
        "one of Mains, Drinks, Sweets, Sides, Other. Never invent a price: list any item without a readable price by name "
        "under unreadable.")
MENU_CATS = ("Mains", "Drinks", "Sweets", "Sides", "Other")


def read_menu(image, media):
    text = call([{"type": "image", "source": {"type": "base64", "media_type": media, "data": image}},
                 {"type": "text", "text": MENU}], max_tokens=6000)
    m = re.search(r"\{.*\}", text, re.S)
    if not m:
        raise ValueError("No JSON in model reply")
    out = json.loads(m.group(0))
    items = []
    for x in out.get("items") or []:
        if not isinstance(x, dict):
            continue
        name, price = x.get("name"), x.get("price")
        if not isinstance(name, str) or not name.strip():
            continue
        if isinstance(price, str):
            try:
                price = float(price.replace(",", "").replace("\u0e3f", "").strip())
            except ValueError:
                price = None
        if isinstance(price, bool) or not isinstance(price, (int, float)) or not price > 0:
            continue
        en = x.get("nameEn")
        items.append({"name": name.strip()[:60], "nameEn": en.strip()[:60] if isinstance(en, str) and en.strip() else None,
                      "price": round(float(price), 2), "category": x.get("category") if x.get("category") in MENU_CATS else "Other"})
        if len(items) >= 80:
            break
    un = [u.strip()[:60] for u in (out.get("unreadable") or []) if isinstance(u, str) and u.strip()][:40]
    return {"items": items, "currency": out.get("currency") if isinstance(out.get("currency"), str) else "THB", "unreadable": un}


PRODUCT = ("This is a camera frame at a Thai street-food stall. Say which of the stall's own menu items it shows. "
           "Menu as [id, name, English name]: %s. Return only a JSON object: {\"isProduct\": true if a dish, drink or "
           "packaged product is clearly in view, \"itemId\": one id from the menu or null, \"confidence\": 0 to 1}. "
           "itemId is null when the item is not on this menu, is not food, or you are unsure. Never guess.")


def valid_product_menu(menu):
    return isinstance(menu, list) and 0 < len(menu) <= 200 and all(
        isinstance(x, dict) and isinstance(x.get("id"), (str, int)) and isinstance(x.get("name"), str) for x in menu)


def read_product(image, media, menu):
    rows = [[str(x["id"]), x["name"], x.get("nameEn") if isinstance(x.get("nameEn"), str) else None] for x in menu]
    text = call([{"type": "image", "source": {"type": "base64", "media_type": media, "data": image}},
                 {"type": "text", "text": PRODUCT % json.dumps(rows, ensure_ascii=False)}], max_tokens=200)
    m = re.search(r"\{.*\}", text, re.S)
    out = json.loads(m.group(0)) if m else {}
    by = {str(x["id"]): x for x in menu}
    hit = by.get(str(out.get("itemId"))) if out.get("itemId") is not None else None
    c = out.get("confidence")
    c = max(0.0, min(1.0, float(c))) if isinstance(c, (int, float)) and not isinstance(c, bool) else 0.0
    return {"itemId": hit["id"] if hit else None, "name": hit["name"] if hit else None,
            "confidence": c if hit else 0.0, "isProduct": out.get("isProduct") is True}


class H(SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=os.path.join(ROOT, "ui"), **k)

    def send_json(self, code, obj):
        data = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("content-type", "application/json")
        self.send_header("content-length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_POST(self):
        if self.path == "/api/confirm":
            try:
                d = json.loads(self.rfile.read(int(self.headers.get("content-length", 0))))
                return self.send_json(*confirm(d if isinstance(d, dict) else {}))
            except Exception as e:
                return self.send_json(400, {"error": str(e)})
        if self.path != "/api/read":
            return self.send_json(404, {"error": "Not found"})
        if not api_key():
            return self.send_json(503, {"error": "No ANTHROPIC_API_KEY set. Add it to .env."})
        try:
            n = int(self.headers.get("content-length", 0))
            d = json.loads(self.rfile.read(n))
            kind = d.get("kind")
            menu = d.get("menu")
            if kind == "explain":
                if not valid_flags(d.get("flags")):
                    return self.send_json(400, {"error": "Explain needs flags, a list of {rule, detail}."})
                return self.send_json(200, explain(d["flags"]))
            if kind == "ask":
                if not valid_ask(d):
                    return self.send_json(400, {"error": "Ask needs question and facts."})
                return self.send_json(200, ask(d["question"], d["facts"], d.get("history")))
            if kind == "menu":
                if not d.get("image"):
                    return self.send_json(400, {"error": "Menu needs image."})
                return self.send_json(200, read_menu(d["image"], d.get("mediaType") or "image/jpeg"))
            if kind == "forensic":
                if not d.get("image"):
                    return self.send_json(400, {"error": "Forensic needs image."})
                return self.send_json(200, forensic(d["image"], d.get("mediaType") or "image/jpeg", d.get("bank")))
            if kind == "product":
                if not d.get("image") or not valid_product_menu(menu):
                    return self.send_json(400, {"error": "Product needs image and menu, a list of {id, name}."})
                return self.send_json(200, read_product(d["image"], d.get("mediaType") or "image/jpeg", menu))
            if (kind not in PROMPTS and kind != "sale") or not d.get("image"):
                return self.send_json(400, {"error": "Need kind (slip, receipt, sale or note) and image."})
            if kind == "sale" and not (isinstance(menu, list) and menu and all(isinstance(x, str) for x in menu)):
                return self.send_json(400, {"error": "Sale needs menu, a list of names."})
            media = d.get("mediaType") or "image/jpeg"
            self.send_json(200, read_image(kind, d["image"], media, menu))
        except urllib.error.HTTPError as e:
            try:
                err = json.load(e).get("error", {})
            except Exception:
                err = {}
            self.send_json(502, {"error": err.get("message", "Upstream error"), "type": err.get("type"), "status": e.code})
        except Exception as e:
            self.send_json(500, {"error": str(e)})


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8080
    print("http://localhost:%d" % port)
    ThreadingHTTPServer(("", port), H).serve_forever()
