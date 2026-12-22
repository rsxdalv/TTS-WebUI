"""Tests that need no model, plus one real generation that runs only with ORPHEUS_REAL_TEST=1
(it downloads the Q4_K_M model, 2.1 GB, and the SNAC decoder, and runs them: about a minute on a 4-core CPU).

    pip install -e ".[test]" && pytest tests
"""

import json
import os
from pathlib import Path

import pytest
from tts_webui_extension.orpheus import infer

UI = Path(__file__).resolve().parents[1] / "tts_webui_extension" / "orpheus" / "ui"


def token(slot, code):
    return infer.AUDIO_BASE + slot * infer.CODES + code


def frame(codes):
    return [token(slot, code) for slot, code in enumerate(codes)]


def test_a_frame_is_spread_over_the_three_codebooks():
    books = infer.codes_from_tokens(frame([1, 2, 3, 4, 5, 6, 7]) + frame([11, 12, 13, 14, 15, 16, 17]))
    assert books == [[1, 11], [2, 5, 12, 15], [3, 4, 6, 7, 13, 14, 16, 17]]


def test_a_bad_frame_is_dropped_and_the_next_one_is_read():
    good, other = frame([1] * 7), frame([2] * 7)
    assert infer.codes_from_tokens(good[:3] + good[4:] + other) == infer.codes_from_tokens(other)
    assert infer.codes_from_tokens(good[4:] + other) == infer.codes_from_tokens(other)
    # text tokens between frames are not audio, and an unfinished last frame is left out
    assert infer.codes_from_tokens([15339, *good, infer.END_OF_SPEECH, *other[:6]]) == infer.codes_from_tokens(good)
    assert infer.codes_from_tokens([]) == [[], [], []]


def test_the_prompt_is_the_one_orpheus_was_trained_with():
    seen = {}

    def tokenize(data, add_bos, special):
        seen.update(data=data, add_bos=add_bos, special=special)
        return [128000, 7, 8]

    assert infer.build_prompt(tokenize, "tara", "Hi") == [128259, 128000, 7, 8, 128009, 128260, 128261, 128257]
    assert seen == {"data": b"tara: Hi", "add_bos": True, "special": False}


def test_control_tokens_are_taken_out_of_the_text_and_emotion_tags_stay():
    assert infer.clean_text("a <laugh>\n b <custom_token_12> c<|eot_id|>") == "a <laugh> b c"
    assert infer.clean_text("<custom_<|x|>token_3>") == ""
    assert infer.clean_text(None) == ""


def test_split_text_cuts_at_sentence_ends_and_keeps_every_word():
    text = " ".join(f"Sentence number {i} has seven words in it." for i in range(40))
    parts = infer.split_text(text, max_words=30)
    assert len(parts) > 1
    assert all(len(p.split()) <= 30 and p.endswith(".") for p in parts)
    assert " ".join(parts) == text
    assert [len(p.split()) for p in infer.split_text("word " * 25, max_words=10)] == [10, 10, 5]
    assert infer.split_text("Hi. " + "word " * 12, max_words=10) == ["Hi.", " ".join(["word"] * 10), "word word"]
    assert infer.split_text("  \n ") == []


class FakeLlm:
    def __init__(self, tokens):
        self.tokens = tokens

    def generate(self, prompt, **sampling):
        yield from self.tokens


def test_generation_stops_at_the_end_of_speech_token_or_at_the_limit():
    done = FakeLlm([*frame([0] * 7), infer.END_OF_SPEECH, 5])
    assert infer.generate_tokens(done, [1], 0.6, 0.8, 1.1, 1600) == (frame([0] * 7), True)
    endless = FakeLlm(frame([0] * 7) * 1000)
    tokens, finished = infer.generate_tokens(endless, [1], 0.6, 0.8, 1.1, 70)
    assert (len(tokens), finished) == (70, False)
    tokens, finished = infer.generate_tokens(endless, [0] * (infer.CONTEXT - 201), 0.6, 0.8, 1.1, 1600)
    assert (len(tokens), finished) == (200, False)
    with pytest.raises(ValueError, match="too long"):
        infer.generate_tokens(endless, [0] * infer.CONTEXT, 0.6, 0.8, 1.1, 1600)


@pytest.mark.parametrize(
    "kwargs, message",
    [
        ({"voice": "bob"}, "unknown voice"),
        ({"temperature": 0}, "temperature"),
        ({"top_p": 1.5}, "top_p"),
        ({"repetition_penalty": 0.9}, "repetition_penalty"),
        ({"text": "<|eot_id|>"}, "no text"),
    ],
)
def test_bad_input_is_refused_before_the_model_is_used(kwargs, message):
    pytest.importorskip("torch")
    with pytest.raises(ValueError, match=message):
        infer.synthesize(None, **{"text": "Hello.", **kwargs})


def test_the_page_offers_what_the_code_has():
    page = json.loads((UI / "page.json").read_text(encoding="utf-8"))
    options = {}

    def walk(node):
        if isinstance(node, dict):
            if node.get("type") == "Select":
                options[node["props"]["bind"]] = [o["value"] for o in node["props"]["options"]]
            for value in node.values():
                walk(value)
        elif isinstance(node, list):
            for value in node:
                walk(value)

    walk(page["root"])
    assert options == {"voice": infer.VOICES, "model_name": list(infer.QUANTS), "device": infer.DEVICES}
    for tag in infer.EMOTIONS:
        assert tag in json.dumps(page)
    assert json.loads((UI / "extension.json").read_text(encoding="utf-8"))["pkg"] == "tts_webui_extension.orpheus"


@pytest.mark.skipif(os.environ.get("ORPHEUS_REAL_TEST") != "1", reason="set ORPHEUS_REAL_TEST=1 to run the model")
def test_real_generation_is_repeatable_with_a_seed():
    import numpy as np

    model = infer.load()
    a = infer.synthesize(model, "Hello there.", seed=7)
    infer.synthesize(model, "Hello again.", seed=8)  # something in the context in between
    b = infer.synthesize(model, "Hello there.", seed=7)
    assert a.truncated_parts == 0 and 0.3 < a.seconds < 8
    assert a.sample_rate == 24000 and abs(a.audio).max() > 0.05
    assert a.audio.shape == b.audio.shape and np.allclose(a.audio, b.audio, atol=1e-4)
