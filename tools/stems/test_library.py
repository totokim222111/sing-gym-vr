from hashlib import sha256
from http.client import HTTPConnection
import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory
from time import monotonic, sleep
import unittest
from unittest.mock import patch
from urllib.parse import urlencode

from library import version_key
from nas_upload import NasUpload
from server import StemsServer
from test_send import HEADERS, running


PAYLOAD = b"0123456789"
TRACK = "songs/2차/Chasing the Horizon (1).MP3"
NAS = "https://example.com"


class FakeNas(NasUpload):
    def forward(self, path, *, expected_url):
        assert path == "check" and expected_url == NAS
        return 200, {"songs": [{"id": "existing", "size": len(PAYLOAD), "sha256": sha256(PAYLOAD).hexdigest()}]}


class LibraryTests(unittest.TestCase):
    def setUp(self):
        folder = Path(self.enterContext(TemporaryDirectory()))
        self.root = folder / "music"
        self.data = folder / "data"
        self.target = self.root / TRACK
        self.target.parent.mkdir(parents=True)
        self.target.write_bytes(PAYLOAD)
        (self.root / "Alpha.ogg").write_bytes(b"another file")
        (self.root / "songs" / "Zeta.wav").write_bytes(b"wav")
        (self.root / "songs" / ".hidden").mkdir()
        (self.root / "songs" / ".hidden" / "song.mp3").write_bytes(b"hidden")
        (self.root / "songs" / "song.txt").write_bytes(b"not audio")
        self.outside = folder / "outside.mp3"
        self.outside.write_bytes(b"outside")
        self.nas = FakeNas(self.data / "nas-upload.json")
        self.server = StemsServer(0, nas=self.nas, library_root=self.root)
        self.port = self.enterContext(running(self.server))

    def call(self, method, path, *, value=None, headers=HEADERS):
        client = HTTPConnection("127.0.0.1", self.port, timeout=5)
        try:
            client.request(method, path, body=None if value is None else json.dumps(value), headers=headers)
            response = client.getresponse()
            return response.status, dict(response.getheaders()), response.read()
        finally:
            client.close()

    def listing(self):
        status, _, body = self.call("GET", "/library")
        self.assertEqual(status, 200, body)
        return json.loads(body)

    def audio(self, path, headers=None, **params):
        return self.call("GET", "/library/audio?" + urlencode({"path": path, **params}), headers=headers or {})

    def test_lists_subfolders_and_saves_existing_root(self):
        listing = self.listing()
        self.assertEqual(listing["root"], str(self.root))
        self.assertEqual(listing["folders"], [{"path": "", "count": 1}, {"path": "songs", "count": 1},
                                              {"path": "songs/2차", "count": 1}])
        files = listing["files"]
        self.assertEqual([file["path"] for file in files], ["Alpha.ogg", "songs/Zeta.wav", TRACK])
        self.assertEqual(files[-1], {"path": TRACK, "folder": "songs/2차", "title": "Chasing the Horizon (1)",
                                     "mtime": str(self.target.stat().st_mtime_ns), "size": len(PAYLOAD)})
        self.assertEqual(self.call("PUT", "/library", value={"root": str(self.outside)})[0], 503)
        self.assertEqual(self.listing()["root"], str(self.root))
        self.assertEqual(self.call("PUT", "/library", value={"root": str(self.target.parent)})[0], 200)
        self.assertEqual(self.listing()["files"][0]["path"], self.target.name)
        with StemsServer(0, nas=self.nas) as fresh:
            self.assertEqual(fresh.library.root(), str(self.target.parent))

    def test_refuses_path_escape_and_filtered_files(self):
        for path in ("../outside.mp3", "songs/../Alpha.ogg", str(self.outside), "/Alpha.ogg",
                     "songs/.hidden/song.mp3", "songs/song.txt", "songs\\Zeta.wav", "Alpha.ogg:other.mp3"):
            with self.subTest(path=path):
                self.assertEqual(self.audio(path)[0], 404)

    def test_refuses_symlinks(self):
        link = self.root / "linked.mp3"
        try:
            link.symlink_to(self.outside)
        except OSError as error:
            self.skipTest(str(error))
        self.assertEqual(self.audio(link.name)[0], 404)
        self.assertNotIn(link.name, [file["path"] for file in self.listing()["files"]])

    def test_range_and_version(self):
        for range_header, content_range, body in (("bytes=2-5", "bytes 2-5/10", b"2345"),
                                                  ("bytes=7-", "bytes 7-9/10", b"789"),
                                                  ("bytes=-2", "bytes 8-9/10", b"89")):
            with self.subTest(range=range_header):
                status, headers, data = self.audio(TRACK, {"Range": range_header})
                self.assertEqual((status, data), (206, body))
                self.assertEqual(headers["Content-Range"], content_range)
                self.assertEqual(headers["Content-Length"], str(len(body)))
                self.assertEqual(headers["Accept-Ranges"], "bytes")
                self.assertEqual(headers["Content-Type"], "audio/mpeg")
                self.assertNotIn("Access-Control-Allow-Origin", headers)
        status, headers, _ = self.audio(TRACK, {"Range": "bytes=10-"})
        self.assertEqual((status, headers["Content-Range"]), (416, "bytes */10"))
        self.assertEqual(self.audio(TRACK)[2], PAYLOAD)
        self.assertEqual(self.audio(TRACK, root=str(self.root), size=len(PAYLOAD),
                                    mtime=str(self.target.stat().st_mtime_ns))[0], 200)
        self.assertEqual(self.audio(TRACK, size=len(PAYLOAD), mtime="0")[0], 409)
        self.assertEqual(self.audio(TRACK, root=str(self.root.parent))[0], 409)

    def test_route_protection(self):
        for method, path in (("GET", "/library"), ("PUT", "/library"), ("POST", "/library/history"),
                             ("GET", "/library/check"), ("POST", "/library/check")):
            with self.subTest(method=method, path=path):
                self.assertEqual(self.call(method, path, headers={})[0], 403)
                self.assertEqual(self.call(method, path, headers={**HEADERS, "Origin": NAS})[0], 403)
        for headers in ({"Sec-Fetch-Site": "cross-site"}, {"Origin": NAS}, {"Host": f"example.com:{self.port}"}):
            with self.subTest(headers=headers):
                status, response, _ = self.audio(TRACK, headers)
                self.assertEqual(status, 403)
                self.assertNotIn("Access-Control-Allow-Origin", response)
        self.assertEqual(self.audio(TRACK, {"Sec-Fetch-Site": "same-origin"})[0], 200)

    def test_merges_history_only_for_original_file_version_and_root(self):
        file = self.listing()["files"][-1]
        result = {**file, "root": str(self.root), "state": "sent", "id": "draft", "nas": NAS,
                  "sha256": sha256(PAYLOAD).hexdigest()}
        status, _, body = self.call("POST", "/library/history", value=result)
        self.assertEqual(status, 200, body)
        entry = json.loads(body)
        self.assertEqual(self.listing()["files"][-1]["history"], entry)
        history = json.loads((self.data / "send-history.json").read_text("utf-8"))
        self.assertEqual(history[str(self.root)][TRACK][version_key(file)], entry)
        other = self.root.parent / "other"
        other_file = other / TRACK
        other_file.parent.mkdir(parents=True)
        other_file.write_bytes(PAYLOAD)
        os.utime(other_file, ns=(self.target.stat().st_atime_ns, self.target.stat().st_mtime_ns))
        self.assertEqual(self.call("PUT", "/library", value={"root": str(other)})[0], 200)
        self.assertNotIn("history", self.listing()["files"][-1])
        self.assertEqual(self.call("PUT", "/library", value={"root": str(self.root)})[0], 200)
        before = self.target.stat()
        os.utime(self.target, ns=(before.st_atime_ns, before.st_mtime_ns + 1_000_000_000))
        self.assertNotIn("history", self.listing()["files"][-1])
        updated = {**result, "mtime": str(self.target.stat().st_mtime_ns), "id": "newer"}
        self.assertEqual(self.call("POST", "/library/history", value=updated)[0], 200)
        self.assertEqual(self.call("POST", "/library/history", value=result)[0], 200)
        self.assertEqual(self.listing()["files"][-1]["history"]["id"], "newer")

    def test_background_check_merges_duplicates_and_reuses_hashes(self):
        def check():
            headers = {**HEADERS, "X-Send-NAS": NAS}
            self.assertEqual(self.call("POST", "/library/check", headers=headers)[0], 202)
            deadline = monotonic() + 5
            while monotonic() < deadline:
                job = json.loads(self.call("GET", "/library/check")[2])
                if job["state"] != "running":
                    return job
                sleep(.02)
            self.fail("중복 확인 시간이 초과됐어요.")

        job = check()
        self.assertEqual((job["state"], job["processed"], job["found"], job["failed"]), ("done", 3, 1, 0))
        files = self.listing()["files"]
        self.assertEqual(files[-1]["history"]["id"], "existing")
        self.assertEqual(files[-1]["history"]["state"], "duplicate")
        self.assertNotIn("history", files[0])
        with patch("library.open_audio") as open_audio:
            self.assertEqual(check()["found"], 1)
            open_audio.assert_not_called()
