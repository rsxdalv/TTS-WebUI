"""Run: pytest tests -q.   The model test needs MAGENTA_HOME to hold the downloaded files and about 12 GiB of free RAM; it takes minutes."""

import os

import pytest

from tts_webui_extension.magenta_rt3 import api


def test_refuses_what_it_can_tell_without_a_model(monkeypatch):
    monkeypatch.setattr(api, "backend", lambda: "jax")
    for kwargs, message in [
        ({"duration": 0}, "duration must be between"),
        ({"duration": api.MAX_DURATION + 1}, "duration must be between"),
        ({"temperature": -1}, "temperature"),
        ({"top_k": 2000}, "top_k"),
        ({"guidance": 9}, "guidance"),
    ]:
        args = {"prompt": "x", "duration": 5, "temperature": 1.0, "top_k": 30, "guidance": 1.4, **kwargs}
        with pytest.raises(api.MagentaError, match=message):
            api.check_request(**args)


def test_windows_is_refused_with_the_way_out(monkeypatch):
    monkeypatch.setattr(api.platform, "system", lambda: "Windows")
    assert api.backend() == ""
    assert "WSL2" in api.unsupported_reason() and "audio.cpp" in api.unsupported_reason()
    with pytest.raises(api.MagentaError, match="no native Windows"):
        api.generate("x", 5)


def test_backends(monkeypatch):
    monkeypatch.setattr(api.platform, "system", lambda: "Linux")
    assert api.backend() == "jax"
    monkeypatch.setattr(api.platform, "system", lambda: "Darwin")
    monkeypatch.setattr(api.platform, "machine", lambda: "arm64")
    assert api.backend() == "mlx"
    monkeypatch.setattr(api.platform, "machine", lambda: "x86_64")
    assert api.backend() == ""  # an Intel Mac has no MLX


def test_missing_files_are_a_message_when_asked_not_to_download(monkeypatch, tmp_path):
    monkeypatch.setenv("MAGENTA_HOME", str(tmp_path))
    monkeypatch.setattr(api, "backend", lambda: "jax")
    assert not api.assets_ready()
    with pytest.raises(api.MagentaError, match="not downloaded"):
        api.generate("x", 2, auto_download=False)


def test_memory_guard_refuses_before_the_model_is_loaded(monkeypatch, tmp_path):
    jax = pytest.importorskip("jax")
    if jax.default_backend() != "cpu":
        pytest.skip("the guard is for a CPU run")
    monkeypatch.setenv("MAGENTA_HOME", str(tmp_path))
    monkeypatch.setattr(api, "backend", lambda: "jax")
    monkeypatch.setattr(api, "assets_ready", lambda: True)
    monkeypatch.setattr(api, "available_memory_gib", lambda: 4.0)
    api.unload()
    with pytest.raises(api.MagentaError, match="Not enough free memory"):
        api.generate("x", 2)


def test_page_files_are_valid_json_and_name_the_gradio_endpoints():
    import json
    from importlib import resources

    ui = resources.files("tts_webui_extension.magenta_rt3") / "ui"
    ext = json.loads((ui / "extension.json").read_text())
    page = json.loads((ui / "page.json").read_text())
    assert ext["ext"]["generate"]["url"] == "/api/gradio/magenta_rt3_generate"
    assert page["id"] == ext["id"] and set(page["calls"]["ext"]) <= set(ext["ext"])
    # every state key that is not omitted is an argument of the generate function
    sent = set(page["state"]) - set(ext["ext"]["generate"]["omit"])
    assert sent == {"text", "duration", "temperature", "top_k", "guidance_scale", "use_mapper"}


@pytest.mark.skipif(not os.environ.get("MAGENTA_RT3_REAL"), reason="set MAGENTA_RT3_REAL=1 (files in MAGENTA_HOME, 12 GiB RAM, minutes)")
def test_real_generation():
    sr, audio, timing = api.generate("warm bass and brushed drums", duration=1.0, auto_download=False)
    assert sr == 48000 and audio.shape == (25 * 1920, 2)
    frames = audio.mean(axis=1).reshape(-1, 1920)
    assert (abs(frames[1:] - frames[:-1]).max(axis=1) > 0).all(), "a frame repeats: the output is not music"
