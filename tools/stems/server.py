import argparse
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import logging
import os
import socket
import tempfile
from threading import Lock
from urllib.parse import parse_qs, quote, unquote, urlsplit
import webbrowser

from processing import CACHE_DIR, LOCAL_DIR, MAX_BYTES, MODEL, STEMS, Separator, StemError, wav_bytes
from nas_upload import MAX_AUDIO, MAX_SONG, NasError, NasUpload, nas_origin
from local_config import local_config
from library import FILE_ERROR, MusicLibrary, byte_range, metadata, open_audio, same_version


DEFAULT_ORIGINS = {
    f"{scheme}://{host}:5237" for scheme in ("http", "https") for host in ("localhost", "127.0.0.1")
}
STEM_HEADERS = "X-Stems-Order, X-Stems-Device, X-Stems-Seconds"
LOG = logging.getLogger(__name__)
SEND_WEB = LOCAL_DIR / "send-web"
STEM_PATHS = ("/health", "/separate")
WEB_TYPES = {".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
             ".css": "text/css; charset=utf-8", ".woff2": "font/woff2", ".webp": "image/webp"}


class StemsServer(ThreadingHTTPServer):
    def __init__(self, port: int, *, nas=None, web_root=SEND_WEB, library_root=None):
        self.separator = Separator()
        self.job = Lock()
        self.nas = nas if nas is not None else NasUpload()
        self.library = MusicLibrary(self.nas.config.parent, library_root)
        self.web_root = web_root.resolve()
        self.origins = DEFAULT_ORIGINS | {
            origin.strip() for origin in os.environ.get("STEMS_ORIGINS", "").split(",") if origin.strip()
        }
        default_url = local_config().get("nasUrl")
        if default_url:
            self.origins.add(nas_origin(default_url))
        super().__init__(("127.0.0.1", port), StemsHandler)

    def server_bind(self):
        if os.name == "nt":
            # Windows SO_REUSEADDR permits a second server to claim the same port.
            self.allow_reuse_address = False
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        super().server_bind()


class StemsHandler(BaseHTTPRequestHandler):
    timeout = 30

    def parse_request(self):
        if not super().parse_request():
            return False
        origins = self.headers.get_all("Origin", [])
        host = f"127.0.0.1:{self.server.server_port}"
        own_host = self.headers.get_all("Host", []) == [host]
        own_origin = origins == ["http://" + host]
        stem = self.path in STEM_PATHS
        if not stem and not own_host:
            self._error(403, "127.0.0.1의 곡 보내기 페이지를 열어 주세요.")
            return False
        if origins and not (own_origin and own_host or stem and len(origins) == 1 and origins[0] in self.server.origins):
            self._error(403, "이 페이지는 로컬 음원 분리 도우미를 사용할 수 없습니다.")
            return False
        return True

    def log_request(self, code="-", size="-"):
        if getattr(self, "path", None) in STEM_PATHS:
            super().log_request(code, size)

    def _respond(self, status, content_type=None, body=b"", *, headers=(), length=None):
        self.close_connection = True
        self.send_response(status)
        self.send_header("Connection", "close")
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        request_headers = getattr(self, "headers", None)
        origins = request_headers.get_all("Origin", []) if request_headers is not None else []
        if getattr(self, "path", None) in STEM_PATHS:
            self.send_header("Vary", "Origin")
            if len(origins) == 1 and origins[0] in self.server.origins:
                self.send_header("Access-Control-Allow-Origin", origins[0])
                self.send_header("Access-Control-Expose-Headers", STEM_HEADERS)
        if status != 204:
            self.send_header("Content-Type", content_type)
            self.send_header("Content-Length", str(len(body) if length is None else length))
        for name, value in headers:
            self.send_header(name, value)
        self.end_headers()
        if self.command != "HEAD" and body:
            self.wfile.write(body)

    def _json(self, status, value):
        body = json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        self._respond(status, "application/json; charset=utf-8", body)

    def _error(self, code, message):
        self._json(code, {"error": message})

    def send_error(self, code, message=None, explain=None):
        # The base handler supplies English text for malformed HTTP and unknown methods.
        self._error(code, "HTTP 요청을 처리할 수 없습니다.")

    def do_OPTIONS(self):
        if self.path not in STEM_PATHS:
            self._error(404, "요청한 주소를 찾을 수 없습니다.")
            return
        self._respond(204, headers=(
            ("Access-Control-Allow-Methods", "GET, POST, OPTIONS"),
            ("Access-Control-Allow-Headers", "Content-Type"),
            ("Access-Control-Allow-Private-Network", "true"),
        ))

    def do_GET(self):
        if self.path == "/health":
            self._json(200, {"ok": True, "version": 1, "model": MODEL,
                             "device": self.server.separator.device, "busy": self.server.job.locked()})
        elif self.path.partition("?")[0] == "/library/audio":
            self._library_audio()
        elif self.path.startswith(("/nas", "/send/", "/library")):
            self._send_route()
        else:
            self._static()

    def do_HEAD(self):
        if self.path.partition("?")[0] == "/library/audio":
            self._library_audio()
        else:
            self._static()

    def _library_audio(self):
        if any(site.lower() == "cross-site" for site in self.headers.get_all("Sec-Fetch-Site", [])):
            self._error(403, "이 PC의 곡 보내기 페이지에서 음원을 열어 주세요.")
            return
        try:
            values = parse_qs(self.path.partition("?")[2], keep_blank_values=True, errors="strict", max_num_fields=4)
            if any(len(value) != 1 for value in values.values()):
                raise ValueError
            root = self.server.library.root()
            if values.get("root", [root])[0] != root:
                raise NasError(409, "음악 폴더가 바뀌었어요. 목록을 다시 불러와 주세요.")
            audio, mime = open_audio(root, values["path"][0])
            with audio:
                info = metadata(os.fstat(audio.fileno()))
                if "size" in values or "mtime" in values:
                    expected = {"size": int(values["size"][0]), "mtime": values["mtime"][0]}
                    if not same_version(info, expected):
                        raise NasError(409, "음원 파일이 바뀌었어요. 목록을 다시 불러와 주세요.")
                size = info["size"]
                headers = [("Accept-Ranges", "bytes"), ("Cross-Origin-Resource-Policy", "same-origin")]
                ranges = self.headers.get_all("Range", [])
                if ranges:
                    bounds = byte_range(ranges[0], size) if len(ranges) == 1 else None
                    if bounds is None:
                        self._respond(416, "text/plain; charset=utf-8", headers=(
                            *headers, ("Content-Range", f"bytes */{size}")))
                        return
                    start, end = bounds
                    audio.seek(start)
                    headers.append(("Content-Range", f"bytes {start}-{end}/{size}"))
                    status, remaining = 206, end - start + 1
                else:
                    status, remaining = 200, size
                self._respond(status, mime, headers=headers, length=remaining)
                try:
                    while self.command == "GET" and remaining:
                        chunk = audio.read(min(remaining, 256 * 1024))
                        if not chunk:
                            break
                        self.wfile.write(chunk)
                        remaining -= len(chunk)
                except OSError:
                    pass
        except (KeyError, ValueError):
            self._error(404, FILE_ERROR)
        except NasError as error:
            self._error(error.status, str(error))
        except (ConnectionError, TimeoutError):
            pass
        except OSError:
            self._error(404, FILE_ERROR)

    def _library_route(self, method, path):
        library = self.server.library
        if method == "GET" and path == "/library":
            try:
                return 200, library.list()
            except NasError as error:
                return error.status, {"error": str(error), "root": library.root()}
        if path == "/library/check":
            if method == "GET":
                return 200, library.progress()
            if method == "POST":
                return 202, library.start_check(self.server.nas, self.headers.get("X-Send-NAS"))
        if (method, path) in (("PUT", "/library"), ("POST", "/library/history")):
            try:
                value = json.loads(self._send_body(8192))
                if not isinstance(value, dict):
                    raise ValueError
            except ValueError:
                raise NasError(400, "음악 폴더 요청을 읽지 못했어요. 다시 시도해 주세요.") from None
            return 200, library.change(value) if method == "PUT" else library.record(value)
        raise NasError(404, "요청한 음악 폴더 기능을 찾을 수 없어요.")

    def _static(self):
        try:
            request_path = unquote(urlsplit(self.path).path, errors="strict")
            parts = request_path[1:].split("/")
            if request_path == "/":
                parts = ["send.html"]
            if (not request_path.startswith("/") or any(not part or part.startswith(".") for part in parts) or
                    any(c in request_path for c in ("\\", ":", "\x00"))):
                raise ValueError
            root = self.server.web_root
            path = root.joinpath(*parts).resolve()
            mime = WEB_TYPES.get(path.suffix)
            if not path.is_relative_to(root) or not mime:
                raise ValueError
            body = path.read_bytes()
        except (OSError, ValueError):
            message = ("곡 보내기 페이지를 준비하려면 이 PC에서 npm run send를 실행해 주세요."
                       if self.path == "/" else "파일을 찾을 수 없어요. 곡 보내기 페이지를 다시 열어 주세요.")
            self._error(404, message)
            return
        self._respond(200, mime, body)

    def _send_body(self, limit):
        lengths = self.headers.get_all("Content-Length", [])
        if len(lengths) != 1 or not lengths[0].isascii() or not lengths[0].isdecimal() or "Transfer-Encoding" in self.headers:
            raise NasError(400, "요청 크기를 확인하지 못했어요. 페이지를 새로고침하고 다시 시도해 주세요.")
        digits = lengths[0].lstrip("0") or "0"
        if len(digits) > len(str(limit)) or int(digits) > limit:
            message = ("파일이 너무 커요. 60 MB 이하의 음원을 선택하세요." if limit == MAX_AUDIO else
                       "보낼 데이터가 너무 커요. 더 짧은 음원으로 다시 시도해 주세요.")
            raise NasError(413, message)
        size = int(digits)
        body = self.rfile.read(size)
        if not size or len(body) != size:
            raise NasError(400, "요청을 끝까지 읽지 못했어요. 다시 시도해 주세요.")
        return body

    def _send_route(self):
        if self.headers.get_all("X-Send", []) != ["1"]:
            self._error(403, "이 PC의 곡 보내기 페이지에서 다시 시도해 주세요.")
            return
        try:
            method, path = self.command, self.path
            nas = self.server.nas
            if path.startswith("/library"):
                status, result = self._library_route(method, path)
            elif method == "GET" and path == "/nas":
                status, result = 200, nas.status()
            elif method == "PUT" and path == "/nas":
                try:
                    value = json.loads(self._send_body(4096))
                    if not isinstance(value, dict):
                        raise ValueError
                except ValueError:
                    raise NasError(400, "NAS 주소와 업로드 키를 다시 입력해 주세요.") from None
                nas.save(value)
                status, result = 200, nas.status()
            elif method == "POST" and path == "/nas/check":
                status, result = 200, {"ok": True}
                try:
                    nas.forward("check", expected_url=self.headers.get("X-Send-NAS"))
                except NasError as error:
                    result = {"ok": False, "status": error.status, "error": str(error)}
            elif method == "GET" and path == "/send/check":
                status, result = nas.forward("check", expected_url=self.headers.get("X-Send-NAS"))
            else:
                parts = path.split("/")
                if method != "PUT" or len(parts) != 4 or parts[1] != "send" or parts[2] not in ("audio", "songs"):
                    raise NasError(404, "요청한 기능을 찾을 수 없어요. 페이지를 다시 열어 주세요.")
                kind = parts[2]
                try:
                    name = unquote(parts[3], errors="strict")
                    if not name or name.startswith(".") or any(c in name for c in "/\\") or "?" in parts[3] or "#" in parts[3]:
                        raise ValueError
                except ValueError:
                    raise NasError(400, "보낼 곡 이름을 확인하고 다시 시도해 주세요.") from None
                limit, mime = (MAX_AUDIO, "application/octet-stream") if kind == "audio" else (MAX_SONG, "application/json")
                status, result = nas.forward(kind + "/" + quote(name, safe=""), "PUT", self._send_body(limit), mime,
                                             expected_url=self.headers.get("X-Send-NAS"))
            self._json(status, result)
        except NasError as error:
            self._error(error.status, str(error))
        except TimeoutError:
            self._error(408, "요청 시간이 초과됐어요. 페이지에서 다시 시도해 주세요.")
        except ConnectionError:
            pass
        except OSError:
            if self.path.startswith("/library"):
                self._error(500, "음악 폴더 설정이나 기록을 읽고 쓰지 못했어요. 로컬 폴더 권한을 확인해 주세요.")
            else:
                raise

    def do_PUT(self):
        self._send_route()

    def _receive_audio(self, audio):
        lengths = self.headers.get_all("Content-Length", [])
        if "Transfer-Encoding" in self.headers:
            raise StemError(400, "Content-Length를 포함해 오디오 파일을 전송해 주세요.")
        if not lengths:
            raise StemError(411, "오디오 파일 크기(Content-Length)가 필요합니다.")
        if len(lengths) != 1 or not (lengths[0].isascii() and lengths[0].isdecimal()):
            raise StemError(400, "오디오 파일 크기가 올바르지 않습니다.")
        digits = lengths[0].lstrip("0") or "0"
        if len(digits) > len(str(MAX_BYTES)) or int(digits) > MAX_BYTES:
            raise StemError(413, "오디오 파일은 80 MB 이하여야 합니다.")

        remaining = int(digits)
        if remaining == 0:
            raise StemError(400, "전송된 오디오 파일이 비어 있습니다.")
        while remaining:
            chunk = self.rfile.read(min(remaining, 256 * 1024))
            if not chunk:
                raise StemError(400, "오디오 파일을 끝까지 받지 못했습니다.")
            audio.write(chunk)
            remaining -= len(chunk)
        audio.seek(0)

    def do_POST(self):
        if self.path.startswith(("/nas", "/send/", "/library")):
            self._send_route()
            return
        if self.path != "/separate":
            self._error(404, "요청한 주소를 찾을 수 없습니다.")
            return
        if not self.server.job.acquire(blocking=False):
            self._error(409, "이미 분리 중입니다.")
            return
        try:
            try:
                with tempfile.TemporaryFile(dir=CACHE_DIR) as audio:
                    self._receive_audio(audio)
                    result = self.server.separator.separate(audio)
                body = wav_bytes(result.samples)
            except StemError as exc:
                if exc.status >= HTTPStatus.INTERNAL_SERVER_ERROR:
                    LOG.exception("분리 작업을 완료하지 못했습니다.")
                self._error(exc.status, str(exc))
            except TimeoutError:
                self._error(408, "오디오 파일 전송 시간이 초과되었습니다.")
            except ConnectionError:
                return
            except Exception:
                LOG.exception("분리 작업을 완료하지 못했습니다.")
                self._error(500, "오디오 분리 중 오류가 발생했습니다. 서버 로그를 확인해 주세요.")
            else:
                self._respond(200, "audio/wav", body, headers=(
                    ("X-Stems-Order", ",".join(STEMS)),
                    ("X-Stems-Device", result.device),
                    ("X-Stems-Seconds", f"{result.seconds:.3f}"),
                ))
        except (ConnectionError, TimeoutError):
            pass  # The client disconnected while we were sending the response.
        finally:
            self.server.job.release()


def main():
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    parser = argparse.ArgumentParser(description="VR GYM 로컬 음원 분리 도우미")
    parser.add_argument("--port", default=os.environ.get("STEMS_PORT", "8765"))
    parser.add_argument("--library", help="곡 보내기 페이지에 표시할 음악 폴더 경로")
    parser.add_argument("--open-send", action="store_true")
    parser.add_argument("--no-browser", action="store_true", help="주소만 표시하고 브라우저를 열지 않아요.")
    args = parser.parse_args()
    try:
        port = int(args.port)
        if not 1 <= port <= 65535:
            raise ValueError
    except ValueError:
        LOG.error("--port 또는 STEMS_PORT에 1~65535 사이의 포트 번호를 입력해 주세요.")
        return 1

    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    try:
        with StemsServer(port, library_root=args.library) as server:
            print(f"준비됨 ({server.separator.device}, 127.0.0.1:{port})", flush=True)
            if args.open_send:
                url = f"http://127.0.0.1:{port}/"
                print(f"VR GYM 곡 보내기 · {url}", flush=True)
                if not args.no_browser:
                    try:
                        webbrowser.open(url)
                    except OSError:
                        pass  # The URL is also available in the terminal.
            server.serve_forever()
    except KeyboardInterrupt:
        pass
    except OSError as exc:
        LOG.error("127.0.0.1:%s에서 시작할 수 없습니다. 포트 사용 여부를 확인해 주세요. (%s)", port, exc)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
