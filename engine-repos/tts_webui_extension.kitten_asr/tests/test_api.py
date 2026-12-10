"""Run: pytest tests -q.   The model test needs KITTEN_ASR_TEST_WAV=<short English clip> and downloads 1.5 GB."""

import os

import pytest

from tts_webui_extension.kitten_asr import api


def test_refuses_unknown_model():
    r = api.transcribe_detailed(__file__, model_name="someone/else")
    assert "Unsupported model" in r["error"]


def test_refuses_quantization_without_a_build():
    r = api.transcribe_detailed(__file__, model_name="KittenML/kitten-asr-tiny", quantization="int8")
    assert "no 'int8' build" in r["error"]


def test_refuses_missing_file_and_empty_input():
    assert "not found" in api.transcribe_detailed("/nope/missing.wav")["error"]
    assert "No audio" in api.transcribe_detailed(None)["error"]


WAV = os.environ.get("KITTEN_ASR_TEST_WAV")


@pytest.mark.skipif(not WAV, reason="set KITTEN_ASR_TEST_WAV to a short English clip")
def test_transcribes_with_tags():
    r = api.transcribe_detailed(WAV, language="English", device="cpu")
    assert "error" not in r, r
    assert r["text"].strip()
    assert r["enriched_text"].strip()
    assert "accent" in r and "emotions" in r and "delivery" in r
