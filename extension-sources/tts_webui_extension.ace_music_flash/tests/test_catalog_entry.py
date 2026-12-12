"""The catalog entry's requirements_by_gpu and the extension's pyproject stay in step.

The heavy dependencies are the entry's `requirements_by_gpu`, not the extension's own dependencies: a marker cannot see
the GPU vendor, so an AMD Linux venv would get vLLM and a CUDA torch. These tests read the repository's extensions.json
and are skipped when the extension is tested outside the repository.
"""
import json
import re
import tomllib
from pathlib import Path

import pytest

from tts_webui_extension.ace_music_flash import installer

HERE = Path(__file__).resolve().parent.parent
PKG = "tts_webui_extension.ace_music_flash"
SHA = "54cc0996633b726a1d01c7cec9e05816ef9b758e"
UPSTREAM = "git+https://github.com/ACE-Music/ACE-Music-V1-Flash@" + SHA


def _entry():
    path = HERE.parent.parent / "extensions.json"
    if not path.is_file():
        pytest.skip("no extensions.json above the extension")
    for e in json.loads(path.read_text(encoding="utf-8"))["tabsInGroups"]["audio-music-generation"]:
        if e["package_name"] == PKG:
            return e
    pytest.fail("the entry is not in extensions.json")


def test_the_extension_itself_depends_on_gradio_only():
    deps = tomllib.loads((HERE / "pyproject.toml").read_text(encoding="utf-8"))["project"]["dependencies"]
    assert deps == ["gradio"], "heavy packages belong to the entry's requirements_by_gpu (AMD must not get them)"


def test_only_nvidia_and_apple_get_heavy_requirements():
    by_gpu = _entry()["requirements_by_gpu"]
    assert set(by_gpu) == {"NVIDIA GPU|linux", "NVIDIA GPU|windows", "Apple M Series Chip"}
    # the keys name a GPU choice (the core's labels) and optionally an OS; nothing else gets any
    for key in by_gpu:
        label, _, goos = key.partition("|")
        assert label in ("NVIDIA GPU", "Apple M Series Chip")
        assert goos in ("", "linux", "windows")


def test_tokens_are_what_the_core_accepts():
    # the core refuses markers, `name @ url`, options and paths (entry.go checkRequirement)
    for key, tokens in _entry()["requirements_by_gpu"].items():
        for t in tokens:
            assert not t.startswith("-"), (key, t)
            assert ";" not in t and " " not in t, (key, t)
            assert re.match(r"^(https://|git\+https://|[A-Za-z0-9][A-Za-z0-9._-]*(\[[A-Za-z0-9,._-]+\])?([<>=!~]=?[A-Za-z0-9.*+!-]+)?$)", t), (key, t)


def test_acemusic_comes_from_the_pinned_commit_with_the_right_extra():
    by_gpu = _entry()["requirements_by_gpu"]
    assert f"{UPSTREAM}#egg=acemusic[pytorch,vllm]" in by_gpu["NVIDIA GPU|linux"]
    assert "vllm==0.34.0" in by_gpu["NVIDIA GPU|linux"]
    assert f"{UPSTREAM}#egg=acemusic[pytorch]" in by_gpu["NVIDIA GPU|windows"]
    assert any(t.endswith("vllm-0.33.0-cp313-cp313-win_amd64.whl") for t in by_gpu["NVIDIA GPU|windows"])
    assert "triton-windows==3.8.0.post29" in by_gpu["NVIDIA GPU|windows"]
    assert by_gpu["Apple M Series Chip"] == [f"{UPSTREAM}#egg=acemusic[mlx]"]
    for tokens in by_gpu.values():
        for t in tokens:
            assert "ACE-Music-V1-Flash" not in t or SHA in t, "unpinned upstream reference"


def test_the_entry_asks_for_python_313_and_the_cu130_row_for_nvidia():
    e = _entry()
    assert e["python"] == "3.13" and e["torch_by_gpu"] == {"NVIDIA GPU": "cu130"}


def test_a_venv_made_for_amd_has_no_acemusic_and_stays_in_setup_mode(monkeypatch):
    """An AMD venv gets none of requirements_by_gpu, so acemusic is not importable there: the fallback is used."""
    from tts_webui_extension.ace_music_flash.settings import Settings

    real = installer.importlib.util.find_spec
    monkeypatch.setattr(installer.importlib.util, "find_spec", lambda n, *a, **k: None if n == "acemusic" else real(n, *a, **k))
    assert installer.python_mode(Settings(), None) == "setup"
