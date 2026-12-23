"""A client for the OpenAI-compatible speech API of TTS WebUI."""

from __future__ import annotations

import http.client
import json
import os
import socket
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

DEFAULT_PORT = 7778
_LOOPBACK = {"127.0.0.1", "localhost", "::1"}


class SpeechError(Exception):
    def __init__(self, message: str, retryable: bool = False):
        super().__init__(message)
        self.retryable = retryable


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    # A redirect would carry the API key to another address.
    def redirect_request(self, *args, **kwargs):
        return None


def normalise_url(url: str) -> str:
    url = url.strip().rstrip("/")
    if "://" not in url:
        url = "http://" + url
    if url.endswith("/v1"):
        url = url[:-3]
    try:
        parts = urllib.parse.urlsplit(url)
        parts.port  # noqa: B018 - raises for a port that is not a number
    except ValueError as exc:
        raise SpeechError(f"Not a valid API address: {url}") from exc
    if parts.scheme not in ("http", "https"):
        raise SpeechError("The API address must start with http:// or https://")
    return url


def _app_settings(root: Path) -> dict:
    try:
        config = json.loads((root / "config.json").read_text(encoding="utf-8"))
        return config.get("extension_openai_tts_api") or {}
    except (OSError, ValueError, AttributeError):
        return {}


def app_url(root: Path | None = None) -> str:
    """The address of this install's speech API."""
    given = os.environ.get("OPENAI_PROXY_HOST")
    if given:
        return normalise_url(given)
    settings = _app_settings(root or Path.cwd())
    host = str(settings.get("host") or "")
    if host in ("", "0.0.0.0", "::", "[::]"):
        host = "127.0.0.1"
    if ":" in host and not host.startswith("["):
        host = f"[{host}]"
    return f"http://{host}:{settings.get('port') or DEFAULT_PORT}"


def app_api_key(url: str, root: Path | None = None) -> str:
    """The app's saved API key, but only for the app's own API."""
    ours = urllib.parse.urlsplit(app_url(root))
    theirs = urllib.parse.urlsplit(normalise_url(url))
    same_host = theirs.hostname == ours.hostname or (
        theirs.hostname in _LOOPBACK and ours.hostname in _LOOPBACK
    )
    if not same_host or theirs.port != ours.port:
        return ""
    key = os.environ.get("OPENAI_API_KEY") or _app_settings(root or Path.cwd()).get(
        "api_key"
    )
    return str(key or "").strip()


class SpeechClient:
    def __init__(self, url: str = "", api_key: str = "", timeout: float = 600):
        self.url = normalise_url(url or app_url())
        self.api_key = api_key.strip() or app_api_key(self.url)
        self.timeout = timeout
        handlers = [_NoRedirect()]
        # A system proxy (common on Windows) must not get requests for this machine.
        if urllib.parse.urlsplit(self.url).hostname in _LOOPBACK:
            handlers.append(urllib.request.ProxyHandler({}))
        self.opener = urllib.request.build_opener(*handlers)

    def _request(self, path: str, body: dict | None = None, timeout=None) -> bytes:
        headers = {"Accept": "*/*"}
        data = None
        if body is not None:
            data = json.dumps(body).encode("utf-8")
            headers["Content-Type"] = "application/json"
        if self.api_key:
            headers["Authorization"] = f"Bearer {self.api_key}"
        request = urllib.request.Request(self.url + path, data=data, headers=headers)
        try:
            with self.opener.open(request, timeout=timeout or self.timeout) as answer:
                return answer.read()
        except urllib.error.HTTPError as exc:
            raise self._http_error(exc) from exc
        except urllib.error.URLError as exc:
            raise SpeechError(
                f"No speech API at {self.url} ({exc.reason}). Start it on the "
                "OpenAI TTS API page (Tools menu).",
                retryable=True,
            ) from exc
        except (TimeoutError, socket.timeout) as exc:
            raise SpeechError("The engine took too long to answer.", True) from exc
        except (http.client.HTTPException, ConnectionError, OSError) as exc:
            raise SpeechError(f"The connection broke: {exc!r}", True) from exc

    @staticmethod
    def _http_error(exc: urllib.error.HTTPError) -> SpeechError:
        try:
            text = exc.read(4000).decode("utf-8", errors="replace")
        except OSError:
            text = ""
        try:
            value = json.loads(text)
            error = value.get("error")
            text = (error or {}).get("message") or value.get("detail") or text
        except (ValueError, AttributeError):
            pass
        if exc.code == 401:
            text = "the API key is missing or wrong"
        return SpeechError(
            f"The speech API answered {exc.code}: {str(text).strip()}",
            retryable=exc.code >= 500 or exc.code in (408, 429),
        )

    def speech(
        self,
        model: str,
        text: str,
        voice: str = "",
        speed: float = 1.0,
        params: dict | None = None,
    ) -> bytes:
        body = {"model": model, "input": text, "response_format": "wav", "speed": speed}
        if voice:
            body["voice"] = voice
        if params:
            body["params"] = params
        return self._request("/v1/audio/speech", body)

    def _items(self, path: str, key: str, timeout: float) -> list:
        try:
            return list(json.loads(self._request(path, timeout=timeout))[key])
        except (ValueError, KeyError, TypeError) as exc:
            raise SpeechError("The speech API answered something unexpected.") from exc

    def models(self) -> list[str]:
        items = self._items("/v1/audio/models", "models", 30)
        return [str(m["id"]) for m in items if isinstance(m, dict) and "id" in m]

    def voices(self, model: str) -> list[tuple[str, str]]:
        """(label, value) pairs. This may start the engine, which takes a while."""
        path = "/v1/audio/voices/" + urllib.parse.quote(model, safe="")
        found = []
        for item in self._items(path, "voices", self.timeout):
            if isinstance(item, str):
                found.append((item, item))
                continue
            value = item.get("value") or item.get("id")
            if value is not None:
                label = item.get("label") or item.get("name") or value
                found.append((str(label), str(value)))
        return found
