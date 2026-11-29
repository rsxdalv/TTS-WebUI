"""The StyleTTS2 adapter against a fake engine (the engine is not installed here).

Run from the repo root with the Gradio host's venv Python:
    python -m unittest tts_webui.openai_adapters.test_styletts2
"""

import os
import sys
import tempfile
import types
import unittest
from unittest import mock

from tts_webui.openai_adapters import loader, styletts2


class FakeEngine:
    """tts_webui_extension.styletts2.main with the real signature of ``tts``."""

    def __init__(self):
        self.calls = []

    def install(self):
        main = types.ModuleType("tts_webui_extension.styletts2.main")

        def tts(text, alpha=0.3, beta=0.7, diffusion_steps=5, embedding_scale=1, **kwargs):
            self.calls.append((text, alpha, beta, diffusion_steps, embedding_scale, kwargs))
            return {"audio_out": (24000, [0.0] * 10)}

        main.tts = tts
        mods = {
            "tts_webui_extension": types.ModuleType("tts_webui_extension"),
            "tts_webui_extension.styletts2": types.ModuleType("tts_webui_extension.styletts2"),
            "tts_webui_extension.styletts2.main": main,
        }
        return mock.patch.dict(sys.modules, mods)


class StyleTTS2AdapterTest(unittest.TestCase):
    def setUp(self):
        self.engine = FakeEngine()
        patch = self.engine.install()
        patch.start()
        self.addCleanup(patch.stop)

    def test_the_contract_the_loader_expects(self):
        self.assertEqual(styletts2.MODELS, ("styletts2",))
        self.assertEqual(loader.adapter_name("tts_webui_extension.styletts2"), "styletts2")
        self.assertIsNotNone(loader.load_adapter("tts_webui_extension.styletts2"))

    def test_a_plain_request_reaches_the_engine_with_voice_and_speed(self):
        out = styletts2.tts_fn("styletts2", "hello", "voices/styletts2/a.wav", 1.2, {})
        self.assertEqual(out["audio_out"][0], 24000)  # the dict goes to the server's WAV converter
        text, alpha, beta, steps, scale, extra = self.engine.calls[0]
        self.assertEqual(text, "hello")
        self.assertEqual((alpha, beta, steps, scale), (0.3, 0.7, 5, 1))
        self.assertEqual(extra, {"voice": "voices/styletts2/a.wav", "speed": 1.2})

    def test_preset_parameters_reach_the_engine(self):
        styletts2.tts_fn("styletts2", "x", None, 1.0, {"alpha": 0.5, "beta": 0.2, "diffusion_steps": 9})
        _, alpha, beta, steps, scale, extra = self.engine.calls[0]
        self.assertEqual((alpha, beta, steps, scale), (0.5, 0.2, 9, 1))
        self.assertEqual(extra, {"voice": None, "speed": 1.0})

    def test_a_preset_voice_and_speed_win_and_do_not_collide(self):
        # the legacy call tts(text, voice=voice, speed=speed, **params) raised TypeError here
        styletts2.tts_fn("styletts2", "x", "request-voice", 1.0, {"voice": "preset-voice", "speed": 0.9})
        extra = self.engine.calls[0][5]
        self.assertEqual(extra, {"voice": "preset-voice", "speed": 0.9})

    def test_the_callers_params_are_not_modified(self):
        params = {"alpha": 0.1}
        styletts2.tts_fn("styletts2", "x", "v", 1.0, params)
        self.assertEqual(params, {"alpha": 0.1})

    def test_the_engine_is_imported_inside_tts_fn_only(self):
        # importing the adapter needs no engine (the module is already imported above, with
        # the engine absent from sys.modules outside this test); the call is what imports it
        with mock.patch.dict(sys.modules, {"tts_webui_extension.styletts2.main": None}):
            with self.assertRaises(ImportError):
                styletts2.tts_fn("styletts2", "x", None, 1.0, {})


class VoicesTest(unittest.TestCase):
    def test_lists_the_wav_files_sorted_with_forward_slashes(self):
        with tempfile.TemporaryDirectory() as d:
            folder = os.path.join(d, "voices", "styletts2")
            os.makedirs(folder)
            for name in ("b.wav", "a.wav", "notes.txt"):
                open(os.path.join(folder, name), "w").close()
            cwd = os.getcwd()
            os.chdir(d)
            try:
                voices = styletts2.voices_fn("styletts2")
            finally:
                os.chdir(cwd)
        self.assertEqual(
            voices,
            [
                {"label": "a", "value": "voices/styletts2/a.wav"},
                {"label": "b", "value": "voices/styletts2/b.wav"},
            ],
        )

    def test_no_folder_no_voices(self):
        with tempfile.TemporaryDirectory() as d:
            cwd = os.getcwd()
            os.chdir(d)
            try:
                self.assertEqual(styletts2.voices_fn("styletts2"), [])
            finally:
                os.chdir(cwd)


if __name__ == "__main__":
    unittest.main()
