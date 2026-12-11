"""Client of the acemusic HTTP API (docs/API.md upstream): make a song, follow it, fetch the audio."""

from __future__ import annotations

import json
import time
import urllib.error
import urllib.request
from dataclasses import dataclass, field
from pathlib import Path
from typing import Callable, Dict, List, Optional

SAMPLE_RATE = 48000
TERMINAL = ("complete", "stopped", "failed", "paused")


class AceError(RuntimeError):
    pass


@dataclass
class Generation:
    path: Path
    session_id: str
    sample_rate: int = SAMPLE_RATE
    seed: Optional[int] = None
    status: str = "complete"
    metadata: Dict = field(default_factory=dict)
    options: Dict = field(default_factory=dict)


class AceClient:
    def __init__(self, base_url: str):
        self.base = base_url.rstrip("/")

    def _call(self, path: str, body: Optional[dict] = None, timeout: float = 30.0):
        data = None if body is None else json.dumps(body).encode("utf-8")
        req = urllib.request.Request(self.base + path, data=data, method="GET" if data is None else "POST")
        try:
            with urllib.request.urlopen(req, timeout=timeout) as r:
                raw = r.read()
        except urllib.error.HTTPError as e:
            detail = e.read().decode("utf-8", "replace")
            try:
                detail = json.loads(detail).get("error", detail)
            except ValueError:
                pass
            raise AceError(f"{path}: HTTP {e.code}: {detail}") from e
        except OSError as e:
            raise AceError(f"{path}: {e}") from e
        return json.loads(raw) if raw else {}

    def info(self) -> dict:
        return self._call("/api/info")

    def create_session(self, caption: str, lyrics: str = "", duration: Optional[float] = None,
                       seed: Optional[int] = None, **extra) -> dict:
        if not caption or not caption.strip():
            raise AceError("a caption (style, mood, instruments) is required")
        body: dict = {"caption": caption.strip()}
        if lyrics and lyrics.strip():
            body["lyrics"] = lyrics
        if duration and duration > 0:  # 0 / None: the model decides
            body["duration"] = float(duration)
        if seed is not None and seed >= 0:
            body["seed"] = int(seed)
        for k, v in extra.items():
            if v not in (None, "", 0, False):  # unset optional controls stay out of the request
                body[k] = v
        # Whole-file result wanted: no live streaming needed, so render once at the end.
        body.setdefault("streaming", False)
        return self._call("/api/sessions", body)

    def session(self, sid: str) -> dict:
        return self._call(f"/api/sessions/{sid}")

    def events(self, sid: str, since: int = 0) -> dict:
        return self._call(f"/api/sessions/{sid}/events?since={since}")

    def stop(self, sid: str) -> dict:
        return self._call(f"/api/sessions/{sid}/stop", {})

    def download(self, sid: str, dest: Path, fmt: str = "flac") -> Path:
        if fmt not in ("flac", "mp3", "wav"):
            raise AceError("format must be flac, mp3 or wav")
        dest = Path(dest)
        dest.parent.mkdir(parents=True, exist_ok=True)
        try:
            with urllib.request.urlopen(f"{self.base}/api/sessions/{sid}/{fmt}", timeout=120) as r:
                dest.write_bytes(r.read())
        except urllib.error.HTTPError as e:
            raise AceError(f"audio is not available yet (HTTP {e.code})") from e
        return dest

    def wait(self, sid: str, on_event: Optional[Callable[[dict], None]] = None, poll: float = 1.0,
             timeout: float = 3600.0, cancelled: Callable[[], bool] = lambda: False) -> dict:
        """Poll the events until the song ends; returns {'status', 'events'}."""
        since, collected, deadline = 0, [], time.monotonic() + timeout
        while True:
            page = self.events(sid, since)
            for ev in page.get("events", []):
                since = max(since, ev.get("seq", since))
                collected.append(ev)
                if on_event:
                    on_event(ev)
                if ev.get("event") == "error":
                    raise AceError(ev.get("message", "generation failed"))
            status = page.get("status", "")
            if status in TERMINAL:
                return {"status": status, "events": collected}
            if cancelled():
                self.stop(sid)
            if time.monotonic() > deadline:
                raise AceError("timed out waiting for the song")
            time.sleep(poll)

    def generate(self, caption: str, lyrics: str = "", duration: Optional[float] = None, seed: Optional[int] = None,
                 out_dir: Optional[Path] = None, fmt: str = "flac", on_event: Optional[Callable[[dict], None]] = None,
                 poll: float = 1.0, cancelled: Callable[[], bool] = lambda: False, **extra) -> Generation:
        song = self.create_session(caption, lyrics, duration, seed, **extra)
        sid = song["id"]
        done = self.wait(sid, on_event=on_event, poll=poll, cancelled=cancelled)
        if done["status"] == "failed":
            raise AceError("generation failed")
        meta: Dict = {}
        for ev in done["events"]:
            if ev.get("event") == "metadata":
                meta.update(ev.get("metadata", {}))
        final = self.session(sid)
        out_dir = Path(out_dir) if out_dir else Path(".")
        path = self.download(sid, out_dir / f"ace_music_flash_{sid}.{fmt}", fmt)
        opts = final.get("options", song.get("options", {}))
        return Generation(path=path, session_id=sid, seed=opts.get("seed"), status=done["status"],
                          metadata=meta, options=opts)


def progress_fraction(ev: dict, duration: Optional[float]) -> Optional[float]:
    """Rough 0..1 progress from an `audio` event (samples end / (48000 * duration))."""
    if ev.get("event") == "audio" and duration:
        return min(1.0, ev["end"] / (ev.get("sample_rate", SAMPLE_RATE) * duration))
    return None
