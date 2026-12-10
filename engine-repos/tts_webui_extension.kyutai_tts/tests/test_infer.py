"""Tests that need no model, plus one real generation that runs only with KYUTAI_REAL_TEST=1
(it downloads the 0.75B model, about 1.9 GB, and runs it on the CPU: about a minute).

    pip install -e ".[test]" && pytest tests
"""

import json
import os
from pathlib import Path

import pytest

from tts_webui_extension.kyutai_tts import infer

UI = Path(__file__).resolve().parents[1] / "tts_webui_extension" / "kyutai_tts" / "ui"


def test_the_environment_does_not_compile_with_inductor_unless_asked():
    # moshi reads this at import: an empty value (set by the user) would turn compilation back on
    assert os.environ.get("NO_TORCH_COMPILE") is not None


def test_split_text_cuts_at_sentence_ends_and_keeps_every_word():
    text = " ".join(f"Sentence number {i} has seven words in it." for i in range(40))
    parts = infer.split_text(text, max_words=50)
    assert len(parts) > 1
    assert all(len(p.split()) <= 50 for p in parts)
    assert all(p.endswith(".") for p in parts)
    assert " ".join(parts) == " ".join(text.split())


def test_split_text_cuts_a_sentence_that_is_too_long_at_a_word():
    parts = infer.split_text("word " * 25, max_words=10)
    assert [len(p.split()) for p in parts] == [10, 10, 5]
    assert infer.split_text("   \n ") == []
    assert infer.split_text("One short sentence.") == ["One short sentence."]


def test_dialogue_turns_are_the_non_empty_lines():
    assert infer.dialogue_turns("Hi, how are you?\n\n  I am fine,\tthanks.  \n") == ["Hi, how are you?", "I am fine, thanks."]
    assert infer.dialogue_turns(" \n ") == []


@pytest.mark.parametrize("voice", ["file:///tmp/me.wav", "/home/me/voice.wav", "./me.wav", "~/me.mp3", "C:\\Users\\me\\v.wav", "C:/v.flac"])
def test_a_voice_from_your_own_audio_is_refused_and_says_why(voice):
    with pytest.raises(ValueError, match="cannot be made from your own audio"):
        infer.voice_path(object(), voice)


@pytest.mark.parametrize("voice", ["", "  ", "../secret.wav", "/etc/passwd", "a/../../b.wav"])
def test_a_bad_voice_name_is_refused_before_any_download(voice):
    class NoHub:
        def get_voice_path(self, name):
            raise AssertionError("the hub was asked for " + name)

    with pytest.raises(ValueError):
        infer.voice_path(NoHub(), voice)


def test_a_missing_embedding_file_is_an_error_and_a_hub_miss_names_the_repo(tmp_path):
    with pytest.raises(ValueError, match="not found"):
        infer.voice_path(object(), str(tmp_path / "x.safetensors"))
    f = tmp_path / "v.safetensors"
    f.write_bytes(b"x")
    assert infer.voice_path(object(), str(f)) == f

    class Miss:
        def get_voice_path(self, name):
            raise FileNotFoundError(name)

    with pytest.raises(ValueError, match="kyutai/tts-voices"):
        infer.voice_path(Miss(), "vctk/nobody.wav")


def test_cfg_snaps_to_a_value_the_distilled_model_was_trained_with():
    class M:
        valid_cfg_conditionings = {1.0, 1.5, 2.0, 2.5, 3.0, 3.5, 4.0}

    assert infer._snap_cfg(M, 2.2) == 2.0
    assert infer._snap_cfg(M, 9) == 4.0
    assert infer._snap_cfg(M, 0.1) == 1.0

    class N:
        valid_cfg_conditionings = set()

    assert infer._snap_cfg(N, 3.0) == 3.0


def test_unknown_model_device_and_precision_are_named():
    with pytest.raises(ValueError, match="unknown model"):
        infer.check_model("kyutai/other")
    with pytest.raises(ValueError, match="unknown device"):
        infer.resolve_device("tpu")
    with pytest.raises(ValueError, match="unknown precision"):
        infer.resolve_dtype("int4", "cpu")


def test_the_curated_voices_are_names_in_the_voices_repo_and_the_default_is_cc0():
    values = [v for _, v in infer.VOICES]
    assert infer.DEFAULT_VOICE in values and len(values) == len(set(values))
    assert infer.DEFAULT_VOICE.startswith("unmute-prod-website/")
    for label, value in infer.VOICES:  # a non-commercial voice says so in its label
        if value.startswith(("expresso/", "ears/")):
            assert "non-commercial" in label
        assert "/" in value and ".." not in value


def test_the_page_offers_the_engines_voices_and_models():
    page = json.loads((UI / "page.json").read_text(encoding="utf-8"))

    def walk(n):
        if isinstance(n, dict):
            yield n
            for v in n.values():
                yield from walk(v)
        elif isinstance(n, list):
            for v in n:
                yield from walk(v)

    selects = {n["props"]["bind"]: n["props"]["options"] for n in walk(page["root"]) if n.get("type") == "Select"}
    want = [{"value": v, "label": l} for l, v in infer.VOICES]
    assert selects["voice"] == want and selects["voice2"] == want
    assert [o["value"] for o in selects["model_name"]] == list(infer.MODELS)
    assert page["state"]["model_name"] == infer.DEFAULT_MODEL and page["state"]["voice"] == infer.DEFAULT_VOICE
    assert [o["value"] for o in selects["precision"]] == infer.PRECISIONS
    assert [o["value"] for o in selects["device"]] == infer.DEVICES
    # every bound field is declared, and the engine takes every declared field
    bound = {n["props"]["bind"] for n in walk(page["root"]) if n.get("props", {}).get("bind")}
    assert bound <= set(page["state"])
    assert page["calls"]["ext"] == ["generate"]


def test_the_extension_json_names_the_engines_route():
    ext = json.loads((UI / "extension.json").read_text(encoding="utf-8"))
    assert ext["pkg"] == "tts_webui_extension.kyutai_tts"
    assert ext["ext"]["generate"]["url"] == "/api/gradio/kyutai_tts_generate"
    assert "use_random_seed" in ext["ext"]["generate"]["omit"]
    main_py = (UI.parent / "main.py").read_text(encoding="utf-8")
    assert 'api_name="kyutai_tts_generate"' in main_py


@pytest.mark.skipif(not os.environ.get("KYUTAI_REAL_TEST"), reason="downloads the 0.75B model and runs it: set KYUTAI_REAL_TEST=1")
def test_real_generation_with_the_small_model_on_the_cpu():
    tts = infer.get("kyutai/tts-0.75b-en-public", "cpu", "float32")
    r = infer.synthesize(tts, "Hello there. This is a short test.", [infer.DEFAULT_VOICE], max_seconds=15)
    assert r.sample_rate == 24000 and 1.5 < r.seconds < 15
    assert r.audio.dtype.name == "float32" and abs(r.audio).max() <= 1.0 and abs(r.audio).max() > 0.01
    with pytest.raises(ValueError, match="one speaker"):
        infer.synthesize(tts, "a\nb", [infer.DEFAULT_VOICE], dialogue=True)


@pytest.mark.skipif(not os.environ.get("KYUTAI_REAL_TEST"), reason="downloads the 0.75B model and runs it: set KYUTAI_REAL_TEST=1")
def test_real_long_text_is_made_in_parts_joined_with_a_pause_and_reports_progress(monkeypatch):
    monkeypatch.setattr(infer, "MAX_WORDS_PER_PASS", 6)
    tts = infer.get("kyutai/tts-0.75b-en-public", "cpu", "float32")
    seen = []
    r = infer.synthesize(
        tts, "The first sentence is here. The second sentence follows it.", [infer.DEFAULT_VOICE], max_seconds=15, on_progress=seen.append
    )
    assert r.parts == 2
    assert seen and seen == sorted(seen) and seen[0] == 0 and seen[-1] > 1.0
    assert seen[-1] <= r.seconds + 0.5  # the prefix and the delay are not counted as speech
