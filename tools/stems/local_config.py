import json
from pathlib import Path


def local_config():
    path = Path(__file__).resolve().parents[2] / ".local" / "config.json"
    try:
        return json.loads(path.read_text(encoding="utf-8-sig"))
    except FileNotFoundError:
        return {}
