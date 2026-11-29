"""The F5-TTS adapter against a fake engine (no F5 install needed).

    python -m unittest tts_webui.openai_adapters.test_f5_tts
"""

import json
import os
import sys
import tempfile
import types
import unittest
from unittest import mock

import numpy as np

from tts_webui.openai_adapters import f5_tts, loader

AUDIO = (24000, np.zeros(2400, dtype=np.float32))


def fake_engine(result=None):
    """sys.modules entries for tts_webui_extension.f5_tts.gradio_app.infer_decorated."""
    calls = []

    def infer_decorated(
        ref_audio_orig,
        ref_text,
        text,
        model,
        remove_silence,
        cross_fade_duration=0.15,
        nfe_step=32,
        speed=1,
        show_info=None,
        **kwargs,
    ):
        calls.append(
            dict(
                ref_audio_orig=ref_audio_orig,
                ref_text=ref_text,
                text=text,
                model=model,
                remove_silence=remove_silence,
                cross_fade_duration=cross_fade_duration,
                nfe_step=nfe_step,
                speed=speed,
                show_info=show_info,
                kwargs=kwargs,
            )
        )
        return {"audio_out": AUDIO} if result is None else result

    pkg = types.ModuleType("tts_webui_extension")
    sub = types.ModuleType("tts_webui_extension.f5_tts")
    app = types.ModuleType("tts_webui_extension.f5_tts.gradio_app")
    app.infer_decorated = infer_decorated
    pkg.f5_tts, sub.gradio_app = sub, app
    mods = {
        "tts_webui_extension": pkg,
        "tts_webui_extension.f5_tts": sub,
        "tts_webui_extension.f5_tts.gradio_app": app,
    }
    return calls, mock.patch.dict(sys.modules, mods)


class AdapterTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        old = os.getcwd()
        os.chdir(self.tmp.name)
        self.addCleanup(os.chdir, old)
        os.makedirs(os.path.join("voices", "f5-tts"))
        for name in ("b.wav", "a.wav", "notes.txt"):
            open(os.path.join("voices", "f5-tts", name), "wb").close()

    def test_the_contract_the_loader_expects(self):
        self.assertEqual(f5_tts.MODELS, ("f5-tts",))
        self.assertEqual(loader.adapter_name("tts_webui_extension.f5_tts"), "f5_tts")
        self.assertIs(loader.load_adapter("tts_webui_extension.f5_tts"), f5_tts)

    def test_every_argument_is_mapped_by_name(self):
        calls, patch = fake_engine()
        with patch:
            out = f5_tts.tts_fn(
                "f5-tts",
                "hello",
                "voices/f5-tts/a.wav",
                1.25,
                {"ref_text": "the clip says", "nfe_step": 16, "remove_silence": True, "seed": 7},
            )
        self.assertEqual(out, {"audio_out": AUDIO})
        (c,) = calls
        self.assertEqual(c["ref_audio_orig"], "voices/f5-tts/a.wav")
        self.assertEqual(c["ref_text"], "the clip says")
        self.assertEqual(c["text"], "hello")
        self.assertEqual(c["speed"], 1.25)
        self.assertEqual(c["nfe_step"], 16)
        self.assertTrue(c["remove_silence"])
        self.assertEqual(c["cross_fade_duration"], 0.15)
        self.assertEqual(c["kwargs"], {"seed": 7})  # the rest goes to the decorators
        self.assertEqual(json.loads(c["model"])["type"], "F5-TTS_v1")
        self.assertIn("model_config", json.loads(c["model"])["custom"])

    def test_defaults_when_the_client_sends_only_text_and_voice(self):
        calls, patch = fake_engine()
        with patch:
            f5_tts.tts_fn("f5-tts", "x", "voices/f5-tts/b.wav", None, {})
        c = calls[0]
        self.assertEqual((c["ref_text"], c["speed"], c["remove_silence"]), ("", 1.0, False))

    def test_a_bare_voice_name_is_looked_up_in_the_voices_folder(self):
        calls, patch = fake_engine()
        with patch:
            f5_tts.tts_fn("f5-tts", "x", "a", 1.0, {})
            f5_tts.tts_fn("f5-tts", "x", "b.wav", 1.0, {})
        self.assertEqual(
            [c["ref_audio_orig"] for c in calls],
            [os.path.join("voices", "f5-tts", "a.wav"), os.path.join("voices", "f5-tts", "b.wav")],
        )

    def test_the_model_variant_can_be_named_or_given_as_the_engines_json(self):
        calls, patch = fake_engine()
        own = json.dumps({"type": "Custom", "custom": {"model_path": "p"}})
        with patch:
            f5_tts.tts_fn("f5-tts", "x", "a", 1.0, {"model": "E2-TTS"})
            f5_tts.tts_fn("f5-tts", "x", "a", 1.0, {"model": own})
            f5_tts.tts_fn("f5-tts", "x", "a", 1.0, {"model": {"type": "OpenF5-TTS"}})
        self.assertEqual(json.loads(calls[0]["model"])["type"], "E2-TTS")
        self.assertEqual(calls[1]["model"], own)
        self.assertEqual(json.loads(calls[2]["model"])["type"], "OpenF5-TTS")

    def test_a_request_without_a_voice_says_what_is_missing(self):
        calls, patch = fake_engine()
        with patch, self.assertRaises(ValueError) as cm:
            f5_tts.tts_fn("f5-tts", "x", None, 1.0, {})
        self.assertIn("reference voice", str(cm.exception))
        self.assertEqual(calls, [])

    def test_an_unknown_voice_is_refused(self):
        calls, patch = fake_engine()
        with patch, self.assertRaises(ValueError) as cm:
            f5_tts.tts_fn("f5-tts", "x", "nobody", 1.0, {})
        self.assertIn("unknown reference voice", str(cm.exception))
        self.assertEqual(calls, [])

    def test_a_file_outside_the_voices_folder_is_refused(self):
        outside = os.path.join(self.tmp.name, "secret.wav")
        open(outside, "wb").close()
        calls, patch = fake_engine()
        for voice in (outside, "secret.wav", os.path.join("voices", "..", "secret.wav")):
            with patch, self.assertRaises(ValueError):
                f5_tts.tts_fn("f5-tts", "x", voice, 1.0, {})
        self.assertEqual(calls, [])

    def test_an_engine_answer_without_audio_is_an_error(self):
        _, patch = fake_engine(result={"audio_out": {"__type__": "update"}})
        with patch, self.assertRaises(RuntimeError):
            f5_tts.tts_fn("f5-tts", "x", "a", 1.0, {})

    def test_the_params_dict_of_the_request_is_not_changed(self):
        _, patch = fake_engine()
        params = {"ref_text": "t", "seed": 1}
        with patch:
            f5_tts.tts_fn("f5-tts", "x", "a", 1.0, params)
        self.assertEqual(params, {"ref_text": "t", "seed": 1})

    def test_voices_are_the_wav_files_of_the_voices_folder(self):
        self.assertEqual(
            f5_tts.voices_fn("f5-tts"),
            [
                {"label": "a", "value": "voices/f5-tts/a.wav"},
                {"label": "b", "value": "voices/f5-tts/b.wav"},
            ],
        )
        os.remove(os.path.join("voices", "f5-tts", "a.wav"))
        os.remove(os.path.join("voices", "f5-tts", "b.wav"))
        os.remove(os.path.join("voices", "f5-tts", "notes.txt"))
        os.rmdir(os.path.join("voices", "f5-tts"))
        self.assertEqual(f5_tts.voices_fn("f5-tts"), [])

    def test_the_voice_a_listing_returns_is_accepted_by_tts_fn(self):
        calls, patch = fake_engine()
        value = f5_tts.voices_fn("f5-tts")[0]["value"]
        with patch:
            f5_tts.tts_fn("f5-tts", "x", value, 1.0, {})
        self.assertEqual(calls[0]["ref_audio_orig"], value)


if __name__ == "__main__":
    unittest.main()
