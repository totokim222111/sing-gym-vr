from contextlib import contextmanager
from http.client import HTTPConnection
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
import unittest

from nas_upload import KEY_ERROR, NasError, NasUpload, nas_origin
from server import StemsServer


KEY = "vgu_" + "a" * 43
HEADERS = {"X-Send": "1"}


@contextmanager
def running(server):
    with server:
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            yield server.server_port
        finally:
            server.shutdown()
            thread.join()


class FakeNas(BaseHTTPRequestHandler):
    def log_request(self, *args):
        pass

    def respond(self, status, body):
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(json.dumps(body).encode())

    def do_GET(self):
        if self.path == "/leak":
            self.server.redirect_followed = True
        if self.headers.get("Authorization") != f"Bearer {KEY}":
            return self.respond(401, {"message": "invalid"})
        if self.server.redirect:
            self.send_response(302)
            self.send_header("Location", "/leak")
            self.end_headers()
        else:
            self.respond(200, {"ok": True, "songs": [], "unexpected": KEY})

    def do_PUT(self):
        if self.headers.get("Authorization") != f"Bearer {KEY}":
            return self.respond(401, {"message": "invalid"})
        self.server.received = (self.path, self.headers.get("Content-Type"), self.rfile.read(int(self.headers["Content-Length"])))
        self.respond(201 if self.path.startswith("/api/upload/audio/") else 200, {"ok": True})


class SendTests(unittest.TestCase):
    def test_url_rules(self):
        self.assertEqual(nas_origin("https://EXAMPLE.com/"), "https://example.com")
        self.assertEqual(nas_origin("http://localhost:1234"), "http://localhost:1234")
        for url in ("http://127.0.0.2", "http://nas.example", "file:///etc/passwd", "https://a@b",
                    "https://a/?", "https://a/#", "https://a/path", "https://a:0", "https://a:65536", "https://a\\b"):
            with self.subTest(url=url), self.assertRaises(NasError):
                nas_origin(url)

    def test_local_routes_and_forwarding(self):
        upstream = ThreadingHTTPServer(("127.0.0.1", 0), FakeNas)
        upstream.redirect = upstream.redirect_followed = False
        with TemporaryDirectory() as directory, running(upstream) as nas_port:
            root = Path(directory)
            web = root / "send-web"
            web.mkdir()
            (web / "send.html").write_text("곡 보내기", encoding="utf-8")
            (web / "worker.js").write_text("export {};", encoding="utf-8")
            (root / "outside.js").write_text("outside", encoding="utf-8")
            nas = NasUpload(root / "nas-upload.json")
            with running(StemsServer(0, nas=nas, web_root=web)) as port:
                def call(method, path, *, body=None, headers=HEADERS):
                    client = HTTPConnection("127.0.0.1", port, timeout=5)
                    try:
                        client.request(method, path, body=body, headers=headers)
                        response = client.getresponse()
                        return response.status, dict(response.getheaders()), response.read()
                    finally:
                        client.close()

                own = f"http://127.0.0.1:{port}"
                foreign = "http://localhost:5237"
                target = f"http://127.0.0.1:{nas_port}"
                self.assertEqual(call("GET", "/", headers={})[2].decode(), "곡 보내기")
                self.assertEqual(call("GET", "/worker.js")[1]["Content-Type"], "text/javascript; charset=utf-8")
                self.assertEqual(call("GET", "/%2e%2e/outside.js")[0], 404)
                self.assertEqual(call("GET", "/nas-upload.json")[0], 404)
                self.assertEqual(call("GET", "/nas", headers={})[0], 403)
                self.assertEqual(call("GET", "/nas", headers={**HEADERS, "Host": f"example.com:{port}"})[0], 403)
                status, headers, _ = call("GET", "/nas", headers={**HEADERS, "Origin": foreign})
                self.assertEqual(status, 403)
                self.assertNotIn("Access-Control-Allow-Origin", headers)
                self.assertEqual(call("OPTIONS", "/nas", headers={**HEADERS, "Origin": own})[0], 404)
                self.assertEqual(call("OPTIONS", "/separate", headers={"Origin": foreign})[1]["Access-Control-Allow-Origin"], foreign)
                self.assertEqual(call("GET", "/send/check")[0], 428)

                def save(key, url=target):
                    return call("PUT", "/nas", body=json.dumps({"url": url, "key": key}), headers={**HEADERS, "Origin": own})

                self.assertEqual(save(KEY)[0], 200)
                status, headers, body = call("GET", "/nas", headers={**HEADERS, "Origin": own})
                self.assertEqual(status, 200)
                self.assertNotIn("Access-Control-Allow-Origin", headers)
                self.assertEqual(json.loads(body), {"configured": True, "url": target, "keyHint": "…aaaa"})
                self.assertEqual(json.loads(nas.config.read_text()), {"url": target, "key": KEY})
                self.assertEqual(save("", "https://other.example")[0], 400)
                self.assertEqual(save("")[0], 200)
                self.assertEqual(json.loads(call("GET", "/send/check")[2]), {"ok": True, "songs": []})
                self.assertEqual(call("GET", "/send/check", headers={**HEADERS, "X-Send-NAS": "https://other.example"})[0], 412)
                self.assertEqual(json.loads(call("POST", "/nas/check")[2]), {"ok": True})
                self.assertEqual(call("PUT", "/send/audio/a%23b.mp3", body=b"mp3")[0], 201)
                self.assertEqual(upstream.received, ("/api/upload/audio/a%23b.mp3", "application/octet-stream", b"mp3"))
                self.assertEqual(call("PUT", "/send/songs/example", body=b"{}")[0], 200)
                self.assertEqual(upstream.received, ("/api/upload/songs/example", "application/json", b"{}"))
                self.assertEqual(call("PUT", "/send/audio/%2Fapi", body=b"mp3")[0], 400)
                self.assertEqual(call("PUT", "/send/audio/a.mp3", headers={**HEADERS, "Content-Length": "60000001"})[0], 413)
                self.assertEqual(call("PUT", "/send/songs/example", headers={**HEADERS, "Content-Length": "24000001"})[0], 413)
                upstream.redirect = True
                self.assertEqual(call("GET", "/send/check")[0], 502)
                self.assertFalse(upstream.redirect_followed)
                self.assertEqual(save("wrong")[0], 200)
                status, _, body = call("POST", "/nas/check")
                self.assertEqual((status, json.loads(body)), (200, {"ok": False, "status": 401, "error": KEY_ERROR}))
                status, _, body = call("GET", "/send/check")
                self.assertEqual((status, json.loads(body)), (401, {"error": KEY_ERROR}))


if __name__ == "__main__":
    unittest.main()
