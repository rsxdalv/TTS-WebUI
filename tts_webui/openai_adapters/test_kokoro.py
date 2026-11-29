"""The Kokoro adapter with a fake engine in sys.modules.

    python -m unittest tts_webui.openai_adapters.test_kokoro
"""

import sys
import types
import unittest
from unittest import mock

from tts_webui.openai_adapters import kokoro, loader


class FakeKokoro:
    def __init__(self):
        self.calls = []

        def tts(**kwargs):
            self.calls.append(kwargs)
            return {"audio_out": (24000, [0.0]), "tokens": "x"}

        pkg = types.ModuleType("tts_webui_extension")
        engine = types.ModuleType("tts_webui_extension.kokoro")
        main = types.ModuleType("tts_webui_extension.kokoro.main")
        main.tts = tts
        choices = types.ModuleType("tts_webui_extension.kokoro.CHOICES")
        choices.CHOICES = {"US Heart": "af_heart", "UK George": "bm_george"}
        pkg.kokoro = engine
        engine.main = main
        engine.CHOICES = choices
        self.modules = {
            "tts_webui_extension": pkg,
            "tts_webui_extension.kokoro": engine,
            "tts_webui_extension.kokoro.main": main,
            "tts_webui_extension.kokoro.CHOICES": choices,
        }


class KokoroAdapterTest(unittest.TestCase):
    def setUp(self):
        self.fake = FakeKokoro()
        patch = mock.patch.dict(sys.modules, self.fake.modules)
        patch.start()
        self.addCleanup(patch.stop)

    def test_the_name_clients_use_maps_to_the_repo_id(self):
        out = kokoro.tts_fn("kokoro", "hi", "bm_george", 1.25, {"use_gpu": False})
        self.assertEqual(out["tokens"], "x")
        self.assertEqual(
            self.fake.calls,
            [
                {
                    "text": "hi",
                    "voice": "bm_george",
                    "speed": 1.25,
                    "model_name": "hexgrad/Kokoro-82M",
                    "use_gpu": False,
                }
            ],
        )

    def test_defaults_when_the_request_has_no_voice_or_speed(self):
        kokoro.tts_fn("kokoro", "hi", None, None, {})
        call = self.fake.calls[0]
        self.assertEqual((call["voice"], call["speed"]), ("af_heart", 1.0))
        kokoro.tts_fn("kokoro", "hi", None, 0, None)  # a zero speed is no speed
        self.assertEqual(self.fake.calls[1]["speed"], 1.0)

    def test_params_never_carry_a_second_value_of_a_request_keyword(self):
        kokoro.tts_fn(
            "kokoro",
            "real text",
            "af_heart",
            1.0,
            {"model_name": "other/model", "text": "x", "voice": "y", "speed": 9},
        )
        call = self.fake.calls[0]
        self.assertEqual(
            (call["model_name"], call["text"], call["voice"], call["speed"]),
            ("hexgrad/Kokoro-82M", "real text", "af_heart", 1.0),
        )

    def test_the_callers_params_are_not_changed(self):
        params = {"model_name": "other"}
        kokoro.tts_fn("kokoro", "hi", None, 1.0, params)
        self.assertEqual(params, {"model_name": "other"})

    def test_voices_come_from_the_engine_choices(self):
        self.assertEqual(
            kokoro.voices_fn("kokoro"),
            [
                {"value": "af_heart", "label": "US Heart"},
                {"value": "bm_george", "label": "UK George"},
            ],
        )

    def test_the_loader_finds_it_by_the_package_name(self):
        adapter = loader.load_adapter("tts_webui_extension.kokoro")
        self.assertIs(adapter, kokoro)
        self.assertEqual(adapter.MODELS, ("kokoro",))
        self.assertTrue(callable(adapter.tts_fn) and callable(adapter.voices_fn))


if __name__ == "__main__":
    unittest.main()
