import threading
import time
from typing import Any

from tts_webui.config import load_config as _load_config_module
from tts_webui.config.config import config
from tts_webui.core_bridge import bridge

# The Go core owns config.json and the React pages change it while this process
# runs (a key saved on the OpenAI TTS API page, an extension enabled). The
# in-memory copy is read again from the core, at most this often, so a running
# server sees the change without a restart.
_REFRESH_SECONDS = 3.0
_last_refresh = time.monotonic()
_refresh_lock = threading.Lock()


def _refresh_config() -> None:
    global _last_refresh
    now = time.monotonic()
    if now - _last_refresh < _REFRESH_SECONDS:
        return
    if not _refresh_lock.acquire(blocking=False):
        return
    try:
        _last_refresh = now
        try:
            # Looked up on the module: the core bridge replaces load_config there.
            fresh = _load_config_module.load_config()
        except Exception:
            return  # the core is not reachable: keep the copy we have
        if not isinstance(fresh, dict):
            return
        for key in [k for k in config if k not in fresh]:
            del config[key]
        config.update(fresh)
    finally:
        _refresh_lock.release()


def get_config_value(namespace: str, key: str, default: Any = None) -> Any:
    """
    Safely get a value from config with namespace support.

    Args:
        namespace: The namespace (section) in config
        key: The key to retrieve
        default: Default value if key doesn't exist

    Returns:
        The value or default if not found
    """
    _refresh_config()
    try:
        if namespace not in config:
            return default
        if key not in config[namespace]:
            return default
        return config[namespace][key]
    except (KeyError, TypeError):
        return default


def set_config_value(namespace: str, key: str, value: Any) -> None:
    """
    Safely set a value in config with namespace support and save it through the Go core.

    Args:
        namespace: The namespace (section) in config
        key: The key to set
        value: The value to store

    Returns:
        None
    """
    bridge.config.set_value(namespace, key, value)

    # Go wrote the file; keep this process's view (get_config_value) in step.
    if not isinstance(config.get(namespace), dict):
        config[namespace] = {}
    config[namespace][key] = value
