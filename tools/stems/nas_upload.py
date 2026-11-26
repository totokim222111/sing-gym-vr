import json
import os
from pathlib import Path
import re
import tempfile
from threading import Lock
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener
from local_config import local_config


MAX_AUDIO = 60_000_000
MAX_SONG = 24_000_000
KEY_ERROR = "키가 맞지 않아요. /note에서 새 키를 만들어 붙여 넣으세요."
CONNECTION_ERROR = "NAS에 연결하지 못했어요. NAS 주소와 네트워크를 확인하고 다시 시도해 주세요."


class NasError(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status


def nas_origin(value):
    error = NasError(400, "NAS 주소를 확인해 주세요. https://로 시작하는 NAS 주소를 입력하세요.")
    if not isinstance(value, str) or any(c.isspace() or ord(c) < 32 or c == "\\" for c in value):
        raise error
    try:
        url = urlsplit(value)
        host = url.hostname
        port = url.port
    except ValueError:
        raise error from None
    if (not host or url.username is not None or url.path not in ("", "/") or
            "?" in value or "#" in value or port == 0 or
            not re.fullmatch(r"[A-Za-z0-9.:-]+", host)):
        raise error
    if url.scheme == "https" or (url.scheme == "http" and host in ("127.0.0.1", "localhost")):
        host = f"[{host}]" if ":" in host else host
        return f"{url.scheme}://{host}" + (f":{port}" if port else "")
    raise error


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


class NasUpload:
    def __init__(self, config=None):
        app_data = Path(os.environ.get("LOCALAPPDATA") or Path.home() / ".local" / "share")
        self.config = config if config is not None else app_data / "my_vr_gym" / "nas-upload.json"
        self.lock = Lock()
        self.http = build_opener(NoRedirect())
        default_url = local_config().get("nasUrl")
        self.default_url = nas_origin(default_url) if default_url else ""

    def _load(self):
        try:
            value = json.loads(self.config.read_text(encoding="utf-8"))
            url, key = nas_origin(value["url"]), value["key"]
            if not isinstance(key, str) or not key or not re.fullmatch(r"[!-~]{1,256}", key):
                raise ValueError
            return url, key
        except FileNotFoundError:
            return self.default_url, ""
        except (KeyError, OSError, ValueError, TypeError, NasError):
            return self.default_url, ""

    def status(self):
        with self.lock:
            url, key = self._load()
        return {"configured": bool(key), "url": url, "keyHint": "…" + key[-4:] if len(key) > 4 else ""}

    def save(self, value):
        url = nas_origin(value.get("url"))
        key = value.get("key")
        if not isinstance(key, str) or (key and not re.fullmatch(r"[!-~]{1,256}", key)):
            raise NasError(400, KEY_ERROR)
        with self.lock:
            if not key:
                old_url, old_key = self._load()
                if url != old_url or not old_key:
                    raise NasError(400, "업로드 키를 입력해 주세요. /note에서 키를 만들 수 있어요.")
                return
            temp = None
            try:
                self.config.parent.mkdir(parents=True, exist_ok=True)
                with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=self.config.parent,
                                                 delete=False) as out:
                    temp = Path(out.name)
                    json.dump({"url": url, "key": key}, out)
                    out.flush()
                    os.fsync(out.fileno())
                os.replace(temp, self.config)
            except OSError:
                raise NasError(500, "NAS 연결을 저장하지 못했어요. 로컬 폴더 권한을 확인하고 다시 시도해 주세요.") from None
            finally:
                if temp is not None:
                    temp.unlink(missing_ok=True)

    def forward(self, path, method="GET", data=None, content_type=None, expected_url=None):
        with self.lock:
            url, key = self._load()
        if expected_url is not None and url != expected_url:
            raise NasError(412, "NAS 주소가 다른 창에서 바뀌었어요. 연결을 다시 확인해 주세요.")
        if not key:
            raise NasError(428, "NAS 연결에서 주소와 업로드 키를 저장해 주세요.")
        headers = {"Authorization": f"Bearer {key}", "Accept": "application/json"}
        if content_type:
            headers["Content-Type"] = content_type
        request = Request(url + "/api/upload/" + path, data=data, headers=headers, method=method)
        try:
            with self.http.open(request, timeout=30) as response:
                result = json.loads(response.read(8_000_000))
                if not isinstance(result, dict):
                    raise ValueError
                if path == "check":
                    songs = []
                    if result.get("ok") is not True or not isinstance(result.get("songs"), list):
                        raise ValueError
                    for row in result["songs"]:
                        if not isinstance(row, dict):
                            raise ValueError
                        song_id, title, size, sha256 = (row.get(field) for field in ("id", "title", "size", "sha256"))
                        if (not isinstance(song_id, str) or not isinstance(title, str) or
                                not isinstance(size, int) or not isinstance(sha256, str) or
                                not re.fullmatch(r"[a-f0-9]{64}", sha256)):
                            raise ValueError
                        if key in song_id or key in title or key in sha256:
                            continue
                        songs.append({"id": song_id, "title": title, "size": size, "sha256": sha256})
                    return response.status, {"ok": True, "songs": songs}
                return response.status, {"ok": True}
        except HTTPError as error:
            with error:
                status = error.code
                if status == 401:
                    message = KEY_ERROR
                elif status == 429:
                    message = "키를 여러 번 틀렸어요. 10분 후 키를 확인하고 다시 시도해 주세요."
                elif 400 <= status < 500:
                    try:
                        message = json.loads(error.read(16_384))["message"]
                        if not isinstance(message, str) or key in message:
                            raise ValueError
                    except (ValueError, KeyError, TypeError, OSError):
                        message = "NAS에서 요청을 거절했어요. 곡과 NAS 설정을 확인하고 다시 시도해 주세요."
                else:
                    message = CONNECTION_ERROR
            raise NasError(status if 400 <= status <= 599 else 502, message) from None
        except (URLError, OSError, ValueError):
            raise NasError(502, CONNECTION_ERROR) from None
