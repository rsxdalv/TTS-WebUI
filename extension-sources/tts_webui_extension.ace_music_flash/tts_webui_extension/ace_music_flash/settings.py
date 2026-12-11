"""Where things live and the user's choices, kept in one JSON file next to the install."""

from __future__ import annotations

import json
import os
from dataclasses import asdict, dataclass, fields
from pathlib import Path

DEFAULT_RELEASE_BASE_URL = (
    "https://github.com/ACE-Music/ACE-Music-V1-Flash/releases/latest/download"
)
PRECISIONS = ("int4", "int8", "bf16", "fp8", "mxfp8")
STAGED_CHOICES = ("auto", "on", "off")
BACKEND_CHOICES = ("auto", "mlx", "pytorch", "cpp")
LM_BACKEND_CHOICES = ("auto", "mlx", "vllm", "transformers", "cpp", "nanovllm")
SOURCE_CHOICES = ("auto", "huggingface", "modelscope")


def home_dir() -> Path:
    """`ACE_MUSIC_FLASH_HOME`, else `data/ace_music_flash` under the working folder (like the other extensions' `data/models/...`)."""
    env = os.environ.get("ACE_MUSIC_FLASH_HOME")
    return Path(env) if env else Path("data") / "ace_music_flash"


@dataclass
class Settings:
    # Language-model precision. int4 is the smallest download (about 1.9 GB) and the one that
    # fits an 8 GB card; "auto" lets `acemusic` choose for the GPU.
    precision: str = "int4"
    # --staged unloads the LM before the audio models run: the 8 GB mode. "auto" = on for <= 9 GiB.
    staged: str = "auto"
    backend: str = "auto"
    lm_backend: str = "auto"
    # Empty strings mean "inside the install folder".
    models_dir: str = ""
    out_dir: str = ""
    # A developer-managed interpreter (ACEMUSIC_PYTHON): a `uv sync --extra ...` checkout's env.
    python: str = ""
    source: str = "auto"
    port: int = 0
    auto_start: bool = True
    startup_timeout: int = 900
    release_base_url: str = DEFAULT_RELEASE_BASE_URL

    def validate(self) -> "Settings":
        def one_of(name, allowed, extra=()):
            value = getattr(self, name)
            if value not in allowed and value not in extra:
                raise ValueError(f"{name} must be one of {', '.join(allowed)}; got {value!r}")

        one_of("precision", PRECISIONS, ("auto",))
        one_of("staged", STAGED_CHOICES)
        one_of("backend", BACKEND_CHOICES)
        one_of("lm_backend", LM_BACKEND_CHOICES)
        one_of("source", SOURCE_CHOICES)
        if not 0 <= int(self.port) <= 65535:
            raise ValueError("port must be 0 (automatic) or a port number")
        return self

    # --- paths -------------------------------------------------------------------------
    def home(self) -> Path:
        return home_dir()

    def bin_dir(self) -> Path:
        return self.home() / "bin"

    def binary(self) -> Path:
        return self.bin_dir() / ("acemusic.exe" if os.name == "nt" else "acemusic")

    def models_path(self) -> Path:
        return Path(self.models_dir) if self.models_dir else self.home() / "models"

    def out_path(self) -> Path:
        return Path(self.out_dir) if self.out_dir else self.home() / "songs"


def settings_file() -> Path:
    return home_dir() / "settings.json"


def load_settings() -> Settings:
    names = {f.name for f in fields(Settings)}
    try:
        raw = json.loads(settings_file().read_text(encoding="utf-8"))
    except (OSError, ValueError):
        raw = {}
    return Settings(**{k: v for k, v in raw.items() if k in names})


def save_settings(settings: Settings) -> Settings:
    settings.validate()
    path = settings_file()
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(asdict(settings), indent=2), encoding="utf-8")
    tmp.replace(path)
    return settings
