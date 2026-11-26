from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import re
import stat
from tempfile import NamedTemporaryFile
from threading import Lock, Thread

from nas_upload import NasError, nas_origin
from local_config import local_config


AUDIO_TYPES = {".mp3": "audio/mpeg", ".m4a": "audio/mp4", ".ogg": "audio/ogg",
               ".wav": "audio/wav", ".flac": "audio/flac"}
FOLDER_ERROR = "음악 폴더를 읽지 못했어요. 공유 폴더 연결과 경로를 확인해 주세요."
FILE_ERROR = "음원 파일을 찾을 수 없어요. 음악 폴더를 다시 불러와 주세요."
BLOCKED_ATTRIBUTES = stat.FILE_ATTRIBUTE_HIDDEN | stat.FILE_ATTRIBUTE_REPARSE_POINT
IDENTITY = ("size", "mtime")


def read_json(path):
    try:
        value = json.loads(path.read_text(encoding="utf-8"))
        return value if isinstance(value, dict) else {}
    except (FileNotFoundError, ValueError):
        return {}


def save_json(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = None
    try:
        with NamedTemporaryFile(mode="w", encoding="utf-8", dir=path.parent, delete=False) as out:
            temp = Path(out.name)
            json.dump(value, out, ensure_ascii=False, separators=(",", ":"))
        os.replace(temp, path)
    finally:
        if temp is not None:
            temp.unlink(missing_ok=True)


def visible_part(part):
    return (bool(part) and not part.startswith(".") and not part.endswith((".", " ")) and
            not any(c in "\\:" or ord(c) < 32 for c in part))


def audio_parts(path):
    parts = path.split("/") if isinstance(path, str) else []
    if not parts or not all(map(visible_part, parts)) or Path(parts[-1]).suffix.lower() not in AUDIO_TYPES:
        raise NasError(404, FILE_ERROR)
    return parts


def blocked(info):
    return stat.S_ISLNK(info.st_mode) or getattr(info, "st_file_attributes", 0) & BLOCKED_ATTRIBUTES


def metadata(info):
    return {"size": info.st_size, "mtime": str(info.st_mtime_ns)}


def same_version(a, b):
    return all(a.get(field) == b.get(field) for field in IDENTITY)


def version_key(file):
    return f'{file["size"]}:{file["mtime"]}'


def stored_entry(history, file):
    return history.get(file["path"], {}).get(version_key(file), {})


def scan(root):
    folders, files = [], []
    try:
        pending = [(root, "")]
        while pending:
            directory, folder = pending.pop()
            count = 0
            with os.scandir(directory) as entries:
                for entry in entries:
                    if not visible_part(entry.name):
                        continue
                    relative = f"{folder}/{entry.name}" if folder else entry.name
                    is_dir = entry.is_dir(follow_symlinks=False)
                    suffix = Path(entry.name).suffix
                    if not is_dir and suffix.lower() not in AUDIO_TYPES:
                        continue
                    # Windows scandir includes this metadata in the directory listing.
                    info = entry.stat(follow_symlinks=False)
                    if blocked(info):
                        continue
                    if is_dir:
                        pending.append((entry.path, relative))
                    elif stat.S_ISREG(info.st_mode):
                        files.append({"path": relative, "folder": folder, "title": entry.name[:-len(suffix)],
                                      **metadata(info)})
                        count += 1
            folders.append({"path": folder, "count": count})
    except (OSError, ValueError) as error:
        raise NasError(503, FOLDER_ERROR) from error
    folders.sort(key=lambda folder: (folder["path"].casefold(), folder["path"]))
    files.sort(key=lambda file: (file["folder"].casefold(), file["folder"], file["title"].casefold(), file["path"]))
    return {"root": root, "folders": folders, "files": files}


def open_audio(root, relative):
    parts = audio_parts(relative)
    try:
        base = Path(root).resolve(strict=True)
        path = base
        for part in parts:
            path = path / part
            if blocked(path.lstat()):
                raise NasError(404, FILE_ERROR)
        path = path.resolve(strict=True)
        if not path.is_relative_to(base) or not path.is_file():
            raise NasError(404, FILE_ERROR)
        return path.open("rb"), AUDIO_TYPES[Path(parts[-1]).suffix.lower()]
    except (OSError, ValueError, RuntimeError):
        raise NasError(404, FILE_ERROR) from None


def byte_range(header, size):
    """Return the inclusive bounds of a single byte range."""
    match = re.fullmatch(r"bytes=([0-9]{0,20})-([0-9]{0,20})", header, re.IGNORECASE)
    if not match or not size:
        return None
    first, last = match.groups()
    if first:
        start, end = int(first), min(int(last), size - 1) if last else size - 1
        return (start, end) if start <= end else None
    if last and int(last):
        return max(0, size - int(last)), size - 1
    return None


def history_entry(file, sha256, song_id, state, nas):
    return {**{field: file[field] for field in ("path", *IDENTITY)}, "sha256": sha256, "id": song_id,
            "state": state, "nas": nas, "at": datetime.now(timezone.utc).isoformat()}


class MusicLibrary:
    def __init__(self, data_dir, override=None):
        self.config = data_dir / "send-library.json"
        self.history_file = data_dir / "send-history.json"
        self.lock = Lock()
        self.override = os.path.abspath(override) if override else None
        self.default_root = local_config().get("musicLibrary") or str(Path.home() / "Music")
        self.check_job = None

    def root(self):
        if self.override is not None:
            return self.override
        try:
            saved = read_json(self.config).get("root")
        except OSError:
            saved = None
        return saved if isinstance(saved, str) and os.path.isabs(saved) else self.default_root

    def _with_history(self, listing):
        with self.lock:
            history = read_json(self.history_file).get(listing["root"], {})
        for file in listing["files"]:
            entry = stored_entry(history, file)
            if entry.get("state") in ("sent", "duplicate"):
                file["history"] = entry
        return listing

    def list(self):
        return self._with_history(scan(self.root()))

    def change(self, value):
        root = value.get("root")
        if not isinstance(root, str) or not root.strip():
            raise NasError(400, "음악 폴더 경로를 입력해 주세요.")
        root = os.path.abspath(os.path.expanduser(root.strip()))
        listing = self._with_history(scan(root))
        with self.lock:
            save_json(self.config, {"root": root})
            self.override = root
        return listing

    def record(self, value):
        root, path, size, mtime, sha256, song_id, state = (
            value.get(field) for field in ("root", "path", "size", "mtime", "sha256", "id", "state"))
        audio_parts(path)
        if (not isinstance(root, str) or not os.path.isabs(root) or type(size) is not int or size < 0 or
                not isinstance(mtime, str) or not re.fullmatch(r"-?[0-9]{1,20}", mtime) or
                not isinstance(sha256, str) or not re.fullmatch(r"[a-f0-9]{64}", sha256) or
                not isinstance(song_id, str) or not song_id or len(song_id) > 512 or
                state not in ("sent", "duplicate")):
            raise NasError(400, "곡의 전송 기록을 확인하지 못했어요.")
        entry = history_entry(value, sha256, song_id, state, nas_origin(value.get("nas")))
        with self.lock:
            history = read_json(self.history_file)
            history.setdefault(root, {}).setdefault(path, {})[version_key(entry)] = entry
            save_json(self.history_file, history)
        return entry

    def progress(self):
        with self.lock:
            return dict(self.check_job) if self.check_job else {"state": "idle"}

    def start_check(self, nas, expected_url):
        root = self.root()
        with self.lock:
            if self.check_job and self.check_job["state"] == "running":
                return dict(self.check_job)
            self.check_job = {"state": "running", "root": root, "processed": 0, "total": 0, "found": 0, "failed": 0}
            result = dict(self.check_job)
        Thread(target=self._check, args=(root, nas, expected_url), daemon=True).start()
        return result

    def _check(self, root, nas, expected_url):
        updates = {}
        try:
            listing = scan(root)
            url = expected_url if expected_url is not None else nas.status()["url"]
            _, index = nas.forward("check", expected_url=url)
            duplicates = {(song["size"], song["sha256"]): song["id"] for song in index["songs"]}
            with self.lock:
                cached = read_json(self.history_file).get(root, {})
                self.check_job["total"] = len(listing["files"])
            for file in listing["files"]:
                path = file["path"]
                entry = stored_entry(cached, file)
                try:
                    if entry.get("sha256"):
                        digest = entry["sha256"]
                    else:
                        audio, _ = open_audio(root, path)
                        with audio:
                            if not same_version(file, metadata(os.fstat(audio.fileno()))):
                                raise NasError(409, FILE_ERROR)
                            digest = hashlib.file_digest(audio, "sha256").hexdigest()
                            if not same_version(file, metadata(os.fstat(audio.fileno()))):
                                raise NasError(409, FILE_ERROR)
                    song_id = duplicates.get((file["size"], digest))
                    updates[path] = (history_entry(file, digest, song_id, "duplicate", url) if song_id else
                                     {field: file[field] for field in ("path", *IDENTITY)} | {"sha256": digest})
                    with self.lock:
                        self.check_job["found"] += int(bool(song_id))
                except (NasError, OSError):
                    with self.lock:
                        self.check_job["failed"] += 1
                with self.lock:
                    self.check_job["processed"] += 1
            with self.lock:
                if updates:
                    history = read_json(self.history_file)
                    current = history.setdefault(root, {})
                    for path, entry in updates.items():
                        versions = current.setdefault(path, {})
                        version = version_key(entry)
                        # Preserve a send result saved before or during this check.
                        existing = versions.get(version, {})
                        if existing == stored_entry(cached, entry) and existing.get("state") not in ("sent", "duplicate"):
                            versions[version] = entry
                    save_json(self.history_file, history)
                self.check_job["state"] = "done"
        except (NasError, OSError) as error:
            with self.lock:
                self.check_job.update(state="error", error=str(error) if isinstance(error, NasError) else
                                      "중복 확인 기록을 저장하지 못했어요. 다시 시도해 주세요.")
