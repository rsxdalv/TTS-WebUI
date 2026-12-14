"""Decorator extensions are retired.

They let a third-party extension wrap every engine's generate function
(`decorator_*` functions in an extension's main.py, loaded here and stacked as
"outer" and "inner"). In practice the only one ever written was the built-in
Save Ogg/Flac, no third-party one is known, and Go (core/internal/audioenc) and
tts_webui.generation now cover what they were for.

The four names stay so that the published engines, which still carry

    @decorator_extension_outer
    ...
    @decorator_extension_inner

keep importing. They return the function unchanged. Nothing is loaded, so an
engine process no longer imports extension code, or asks the core about it, at
start-up.

New engines do not need these, or any other decorator: see tts_webui/generation.
"""

import json
import os

# Set by the Go core for extension processes: the resolved decorators of both
# classes, {"outer": ..., "inner": ...}. Only read to say they are ignored.
DECORATORS_ENV = "TTS_WEBUI_DECORATORS"


def _warn_if_configured():
    try:
        resolved = json.loads(os.environ.get(DECORATORS_ENV) or "{}")
        names = [
            x.get("name", x.get("package_name", "?"))
            for cls in ("outer", "inner")
            for x in resolved.get(cls, {}).get("extensions", [])
            if x.get("enabled")
        ]
    except Exception:
        return
    if names:
        print(
            "Decorator extensions are retired and ignored: "
            + ", ".join(sorted(set(names)))
        )


_warn_if_configured()


def decorator_extension_outer(fn):
    return fn


def decorator_extension_inner(fn):
    return fn


def decorator_extension_outer_generator(fn):
    return fn


def decorator_extension_inner_generator(fn):
    return fn
