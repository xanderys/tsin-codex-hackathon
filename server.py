#!/usr/bin/env python3
"""Serves ui/ and POST /api/read (slip or receipt image to JSON via Claude)."""
import json, os, re, sys, urllib.request, urllib.error
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

ROOT = os.path.dirname(os.path.abspath(__file__))
MODEL = "claude-sonnet-5-5"

PROMPTS = {
    "slip": ("This is a bank transfer slip. Return only a JSON object with keys: "
             "amount (number), currency, date (YYYY-MM-DD), time (HH:MM), senderName, "
             "receiverName, bankName, reference. Use null for any field you cannot read "
             "clearly. Never guess."),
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
           "fraud. Return only the text.\n\nFlags:\n%s")

SALE = ("This photo shows a customer's phone with a bank transfer slip, next to the product a street-food "
        "vendor sold. Return only a JSON object: {\"slip\": {amount (number), date (YYYY-MM-DD), time (HH:MM), "
        "senderName, receiverName, bankName, reference}, \"item\": {name, confidence (0 to 1)}}. "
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
    if kind == "sale":
        slip, item = out.get("slip") or {}, out.get("item") or {}
        ok = item.get("name") in menu
        out = {"slip": {k: slip.get(k) for k in ("amount", "date", "time", "senderName", "receiverName", "bankName", "reference")},
               "item": {"name": item["name"] if ok else None, "confidence": item.get("confidence") if ok else None}}
    return out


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
