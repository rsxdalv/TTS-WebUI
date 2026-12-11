import json
import sys
from pathlib import Path

import pytest

UI = Path(__file__).resolve().parent.parent / "tts_webui_extension" / "ace_music_flash" / "ui"


def load(name):
    return json.loads((UI / name).read_text(encoding="utf-8"))


def walk(node):
    yield node
    for c in node.get("children", []) if isinstance(node, dict) else []:
        yield from walk(c)


def test_record_matches_page():
    ext, page = load("extension.json"), load("page.json")
    assert page["id"] == ext["id"] and page["history"] == ext["id"]
    assert set(page["calls"]["ext"]) <= set(ext["ext"])
    assert ext["ext"]["generate"]["url"].startswith("/api/gradio/")
    assert ext["pkg"] == "tts_webui_extension.ace_music_flash"


def test_every_bound_field_is_page_state_and_a_generate_parameter():
    import inspect
    from tts_webui_extension.ace_music_flash.generation import generate

    page = load("page.json")
    bound = {n["props"]["bind"] for n in walk(page["root"]) if isinstance(n, dict) and "bind" in n.get("props", {})}
    params = set(inspect.signature(generate).parameters)
    assert bound <= set(page["state"])
    # every state field the host route forwards must be a parameter generate() takes
    assert (set(page["state"]) - {"use_random_seed"}) <= params | {"use_random_seed"}
    assert bound - {"use_random_seed"} <= params


def test_gradio_tab_builds_under_the_hosts_shim(home):
    """The Gradio tab must build under the repo's zero-gradio shim (what Mirror/Lite draw)."""
    repo = Path(__file__).resolve().parents[3]
    shim = repo / "tts_webui" / "zero_gradio" / "shim"
    if not shim.is_dir():
        pytest.skip("not inside the TTS WebUI checkout")
    sys.path.insert(0, str(shim))
    for m in [m for m in sys.modules if m == "gradio" or m.startswith("gradio.")]:
        del sys.modules[m]
    try:
        import gradio as gr
        from tts_webui_extension.ace_music_flash.main import extension__tts_generation_webui

        with gr.Blocks(title="t") as blocks:
            info = extension__tts_generation_webui()
        cfg = blocks.config()
        names = {d.get("api_name") for d in cfg["dependencies"]}
        assert {"ace_music_flash_generate", "ace_music_flash_install", "ace_music_flash_start",
                "ace_music_flash_stop", "ace_music_flash_download", "ace_music_flash_save_settings"} <= names
        assert info["extension_class"] == "audio-music-generation"
    finally:
        sys.path.remove(str(shim))
        for m in [m for m in sys.modules if m == "gradio" or m.startswith("gradio.")]:
            del sys.modules[m]
