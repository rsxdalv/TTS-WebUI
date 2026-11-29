"""The VALL-E X adapter against a fake engine (the engine's venv is not needed).

Run from the repo root with a Python that has numpy (the Gradio host's venv does):
    python -m unittest tts_webui.openai_adapters.test_vall_e_x
"""

import sys
import types
import unittest
from unittest import mock

from tts_webui.openai_adapters import loader, vall_e_x


def fake_engine(result=None):
    """sys.modules entries that make `tts_webui_extension.vall_e_x.api.tts` importable;
    the fake has the engine's real signature, so a duplicated or unknown keyword fails
    like it would there."""
    calls = []

    def tts(text, prompt, language, accent, mode):
        calls.append(dict(text=text, prompt=prompt, language=language, accent=accent, mode=mode))
        return result if result is not None else {"audio_out": (24000, [0.0])}

    api = types.ModuleType("tts_webui_extension.vall_e_x.api")
    api.tts = tts
    modules = {
        "tts_webui_extension": types.ModuleType("tts_webui_extension"),
        "tts_webui_extension.vall_e_x": types.ModuleType("tts_webui_extension.vall_e_x"),
        "tts_webui_extension.vall_e_x.api": api,
    }
    return calls, mock.patch.dict(sys.modules, modules)


class ValleXAdapterTest(unittest.TestCase):
    def test_the_contract_the_loader_expects(self):
        self.assertEqual(vall_e_x.MODELS, ("vall-e-x",))
        self.assertEqual(loader.adapter_name("tts_webui_extension.vall_e_x"), "vall_e_x")
        self.assertIs(loader.load_adapter("tts_webui_extension.vall_e_x"), vall_e_x)

    def test_defaults_when_the_client_sends_nothing(self):
        calls, patch = fake_engine()
        with patch:
            out = vall_e_x.tts_fn("vall-e-x", "Hello", None, 1.0, {})
        self.assertEqual(out, {"audio_out": (24000, [0.0])})
        self.assertEqual(
            calls,
            [dict(text="Hello", prompt="", language="English", accent="no-accent", mode="short")],
        )

    def test_client_params_override_the_defaults_without_a_duplicate_keyword(self):
        calls, patch = fake_engine()
        params = {"prompt": "speaker_a", "language": "日本語", "accent": "日本語", "mode": "sliding-window"}
        with patch:
            vall_e_x.tts_fn("vall-e-x", "こんにちは", "ignored", 2.0, params)  # TypeError in the legacy adapter
        self.assertEqual(
            calls,
            [dict(text="こんにちは", prompt="speaker_a", language="日本語", accent="日本語", mode="sliding-window")],
        )

    def test_a_partial_override_keeps_the_other_defaults(self):
        calls, patch = fake_engine()
        with patch:
            vall_e_x.tts_fn("vall-e-x", "Hi", None, None, {"mode": "long"})
        self.assertEqual(calls[0]["mode"], "long")
        self.assertEqual(calls[0]["language"], "English")
        self.assertEqual(calls[0]["accent"], "no-accent")

    def test_keys_the_engine_does_not_take_are_dropped(self):
        calls, patch = fake_engine()
        with patch:
            vall_e_x.tts_fn("vall-e-x", "Hi", None, 1.0, {"temperature": 0.7, "model_name": "x", "mode": "short"})
        self.assertEqual(set(calls[0]), {"text", "prompt", "language", "accent", "mode"})

    def test_params_are_not_modified_and_none_is_fine(self):
        calls, patch = fake_engine()
        params = {"mode": "long"}
        with patch:
            vall_e_x.tts_fn("vall-e-x", "Hi", None, None, params)
            vall_e_x.tts_fn("vall-e-x", "Hi", None, None, None)
        self.assertEqual(params, {"mode": "long"})
        self.assertEqual(len(calls), 2)

    def test_the_engine_is_imported_only_when_asked_for_audio(self):
        # importing the adapter must not need the engine (it lives in another venv)
        with mock.patch.dict(sys.modules, {"tts_webui_extension": None}):
            self.assertEqual(vall_e_x.voices_fn("vall-e-x"), [])
            with self.assertRaises(ImportError):
                vall_e_x.tts_fn("vall-e-x", "Hi", None, 1.0, {})

    def test_the_legacy_voice_list_was_empty_and_stays_so(self):
        self.assertEqual(vall_e_x.voices_fn("vall-e-x"), [])


if __name__ == "__main__":
    unittest.main()
