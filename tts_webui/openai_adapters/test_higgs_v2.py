"""The Higgs V2 adapter against a fake engine (the Higgs venv is not installed here).

    python -m unittest tts_webui.openai_adapters.test_higgs_v2
"""

import os
import sys
import tempfile
import types
import unittest
from unittest import mock

import numpy as np

from tts_webui.openai_adapters import higgs_v2


class FakeEngine:
    """tts_webui_extension.higgs_v2.api with a recording tts."""

    def __init__(self):
        self.calls = []
        api = types.ModuleType("tts_webui_extension.higgs_v2.api")
        api.tts = self.tts
        higgs = types.ModuleType("tts_webui_extension.higgs_v2")
        higgs.api = api
        ext = types.ModuleType("tts_webui_extension")
        ext.higgs_v2 = higgs
        self.modules = {
            "tts_webui_extension": ext,
            "tts_webui_extension.higgs_v2": higgs,
            "tts_webui_extension.higgs_v2.api": api,
        }

    def tts(self, text, **kwargs):
        self.calls.append((text, kwargs))
        return {"audio_out": (22050, np.zeros(100, dtype=np.float32))}


class HiggsAdapterTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = os.path.realpath(tmp.name)
        self.voices = os.path.join(self.root, "voices", "higgs_v2")
        os.makedirs(self.voices)
        for name in ("b.wav", "a.wav", "notes.txt"):
            open(os.path.join(self.voices, name), "w").close()
        open(os.path.join(self.root, "secret.wav"), "w").close()
        patch = mock.patch.object(higgs_v2, "_voices_dir", return_value=self.voices)
        patch.start()
        self.addCleanup(patch.stop)
        self.engine = FakeEngine()
        mods = mock.patch.dict(sys.modules, self.engine.modules)
        mods.start()
        self.addCleanup(mods.stop)

    def run_tts(self, text="hi", voice=None, speed=1.0, params=None):
        return higgs_v2.tts_fn("higgs_v2", text, voice, speed, params or {})

    def test_the_catalog_name(self):
        self.assertEqual(higgs_v2.MODELS, ("higgs_v2",))

    def test_no_voice_means_no_cloning_and_the_result_is_the_engines(self):
        out = self.run_tts()
        self.assertEqual(self.engine.calls, [("hi", {"audio_prompt_path": None})])
        self.assertEqual(out["audio_out"][0], 22050)

    def test_random_and_none_are_no_voice(self):
        for v in ("random", "none", "", "  "):
            self.run_tts(voice=v)
        self.assertTrue(all(c[1]["audio_prompt_path"] is None for c in self.engine.calls))

    def test_voice_forms_name_the_same_file(self):
        want = os.path.join(self.voices, "a.wav")
        for v in ("a.wav", "higgs_v2/a.wav", "voices/higgs_v2/a.wav", "voices\\higgs_v2\\a.wav"):
            self.engine.calls.clear()
            self.run_tts(voice=v)
            self.assertEqual(self.engine.calls[0][1]["audio_prompt_path"], want, v)

    def test_a_voice_outside_the_folder_is_refused_before_the_engine_runs(self):
        for v in ("../../secret.wav", "voices/higgs_v2/../../secret.wav", os.path.join(self.root, "secret.wav"), "notes.txt", "missing.wav"):
            with self.assertRaises(ValueError, msg=v):
                self.run_tts(voice=v)
        self.assertEqual(self.engine.calls, [])

    def test_a_preset_audio_prompt_path_wins_over_voice_and_is_checked_too(self):
        self.run_tts(voice="a.wav", params={"audio_prompt_path": "voices/higgs_v2/b.wav"})
        self.assertEqual(self.engine.calls[0][1]["audio_prompt_path"], os.path.join(self.voices, "b.wav"))
        with self.assertRaises(ValueError):
            self.run_tts(params={"audio_prompt_path": "../../secret.wav"})

    def test_params_are_whitelisted_and_typed(self):
        self.run_tts(
            params={
                "temperature": "0.5",
                "seed": "7",
                "scene_description": "quiet room",
                "interrupt_flag": object(),
                "model_name": "x",
            }
        )
        self.assertEqual(
            self.engine.calls[0][1],
            {"audio_prompt_path": None, "temperature": 0.5, "seed": 7, "scene_description": "quiet room"},
        )

    def test_bad_numbers_are_value_errors(self):
        with self.assertRaises(ValueError):
            self.run_tts(params={"temperature": "hot"})
        with self.assertRaises(ValueError):
            self.run_tts(params={"seed": "x"})
        self.assertEqual(self.engine.calls, [])

    def test_speed_is_ignored(self):
        self.run_tts(speed=3.0)
        self.assertNotIn("speed", self.engine.calls[0][1])

    def test_voices_list_only_wavs_sorted_with_the_relative_path(self):
        self.assertEqual(
            higgs_v2.voices_fn("higgs_v2"),
            [
                {"value": "voices/higgs_v2/a.wav", "label": "a.wav"},
                {"value": "voices/higgs_v2/b.wav", "label": "b.wav"},
            ],
        )

    def test_voices_of_a_missing_folder_are_empty(self):
        with mock.patch.object(higgs_v2, "_voices_dir", return_value=os.path.join(self.root, "nope")):
            self.assertEqual(higgs_v2.voices_fn("higgs_v2"), [])

    def test_a_voice_value_from_the_list_round_trips(self):
        for item in higgs_v2.voices_fn("higgs_v2"):
            self.engine.calls.clear()
            self.run_tts(voice=item["value"])
            self.assertTrue(self.engine.calls[0][1]["audio_prompt_path"].endswith(item["label"]))

class VoicesFolderTest(unittest.TestCase):
    def test_the_folder_is_the_one_the_engine_lists(self):
        # tts_webui_extension.higgs_v2.api.get_voices: get_path_from_root("voices", "higgs_v2")
        from tts_webui.utils.get_path_from_root import get_path_from_root

        self.assertEqual(higgs_v2._voices_dir(), os.path.realpath(get_path_from_root("voices", "higgs_v2")))

    def test_importing_the_adapter_needs_no_engine(self):
        self.assertNotIn("tts_webui_extension.higgs_v2", sys.modules)


if __name__ == "__main__":
    unittest.main()
