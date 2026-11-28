import json, os, sys, urllib.error
from http.server import BaseHTTPRequestHandler

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import server

MAX = 6 * 1024 * 1024


class handler(BaseHTTPRequestHandler):
    def send_json(self, code, obj):
        data = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("content-type", "application/json")
        self.send_header("content-length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_POST(self):
        if not server.api_key():
            return self.send_json(503, {"error": "No ANTHROPIC_API_KEY set."})
        try:
            n = int(self.headers.get("content-length", 0))
            if n > MAX:
                return self.send_json(413, {"error": "Body over 6 MB."})
            d = json.loads(self.rfile.read(n))
            kind = d.get("kind")
            if kind == "explain":
                if not server.valid_flags(d.get("flags")):
                    return self.send_json(400, {"error": "Explain needs flags, a list of {rule, detail}."})
                return self.send_json(200, server.explain(d["flags"]))
            if kind == "ask":
                if not server.valid_ask(d):
                    return self.send_json(400, {"error": "Ask needs question and facts."})
                return self.send_json(200, server.ask(d["question"], d["facts"], d.get("history")))
            if kind == "menu":
                if not d.get("image"):
                    return self.send_json(400, {"error": "Menu needs image."})
                return self.send_json(200, server.read_menu(d["image"], d.get("mediaType") or "image/jpeg"))
            if kind == "forensic":
                if not d.get("image"):
                    return self.send_json(400, {"error": "Forensic needs image."})
                return self.send_json(200, server.forensic(d["image"], d.get("mediaType") or "image/jpeg", d.get("bank")))
            if kind == "product":
                if not d.get("image") or not server.valid_product_menu(d.get("menu")):
                    return self.send_json(400, {"error": "Product needs image and menu, a list of {id, name}."})
                return self.send_json(200, server.read_product(d["image"], d.get("mediaType") or "image/jpeg", d["menu"]))
            if kind not in ("slip", "receipt", "sale", "note") or not d.get("image"):
                return self.send_json(400, {"error": "Need kind (slip, receipt, sale or note) and image."})
            menu = d.get("menu")
            if kind == "sale" and not (isinstance(menu, list) and menu and all(isinstance(x, str) for x in menu)):
                return self.send_json(400, {"error": "Sale needs menu, a list of names."})
            media = d.get("mediaType") or "image/jpeg"
            self.send_json(200, server.read_image(kind, d["image"], media, menu))
        except urllib.error.HTTPError as e:
            try:
                err = json.load(e).get("error", {})
            except Exception:
                err = {}
            self.send_json(502, {"error": err.get("message", "Upstream error"), "type": err.get("type"), "status": e.code})
        except Exception as e:
            self.send_json(500, {"error": str(e)})
