"""The Chatterbox adapter, with the engine faked (its venv is not installed here).

    python -m unittest tts_webui.openai_adapters.test_chatterbox
"""

import os
import sys
import tempfile
import types
import unittest
from unittest import mock

import numpy as np

from tts_webui.openai_adapters import chatterbox, loader, server


class FakeEngine:
    """tts_webui_extension.chatterbox.api with a recording tts."""

    def __init__(self):
        self.calls = []
        self.result = {"audio_out": (24000, np.zeros(240, dtype=np.float32))}

    def tts(self, *args, **kwargs):
        self.calls.append((args, kwargs))
        return self.result

    def __enter__(self):
        pkg = types.ModuleType("tts_webui_extension")
        sub = types.ModuleType("tts_webui_extension.chatterbox")
        api = types.ModuleType("tts_webui_extension.chatterbox.api")
        api.tts = self.tts
        pkg.chatterbox, sub.api = sub, api
        self.patch = mock.patch.dict(
            sys.modules,
            {
                "tts_webui_extension": pkg,
                "tts_webui_extension.chatterbox": sub,
                "tts_webui_extension.chatterbox.api": api,
            },
        )
        self.patch.start()
        return self

    def __exit__(self, *a):
        self.patch.stop()


class TtsFnTest(unittest.TestCase):
    def test_defaults_chunked_and_no_reference_clip(self):
        with FakeEngine() as eng:
            out = chatterbox.tts_fn("chatterbox", "hello", None, 1.0, {})
        self.assertIs(out, eng.result)
        self.assertEqual(eng.calls, [(("hello",), {"audio_prompt_path": None, "chunked": True})])

    def test_random_means_no_reference_clip(self):
        with FakeEngine() as eng:
            chatterbox.tts_fn("chatterbox", "x", "random", 1.0, {})
        self.assertIsNone(eng.calls[0][1]["audio_prompt_path"])

    def test_the_voice_is_the_reference_clip(self):
        with FakeEngine() as eng:
            chatterbox.tts_fn("chatterbox", "x", "/abs/clip.wav", 1.0, {})
        self.assertEqual(eng.calls[0][1]["audio_prompt_path"], "/abs/clip.wav")

    def test_a_preset_clip_and_language_win_over_the_voice(self):
        params = {"audio_prompt_path": "/abs/preset.wav", "language_id": "de", "cfg_weight": 0.3}
        with FakeEngine() as eng:
            chatterbox.tts_fn("chatterbox", "x", "some-preset-name", 1.0, params)
        _, kwargs = eng.calls[0]
        self.assertEqual(kwargs["audio_prompt_path"], "/abs/preset.wav")
        self.assertEqual(kwargs["language_id"], "de")
        self.assertEqual(kwargs["cfg_weight"], 0.3)
        self.assertEqual(kwargs["chunked"], True)

    def test_a_preset_can_ask_for_random(self):
        with FakeEngine() as eng:
            chatterbox.tts_fn("chatterbox", "x", "/abs/clip.wav", 1.0, {"audio_prompt_path": "random"})
        self.assertIsNone(eng.calls[0][1]["audio_prompt_path"])

    def test_a_client_can_turn_chunking_off_and_the_params_are_not_mutated(self):
        params = {"chunked": False, "audio_prompt_path": "/abs/p.wav"}
        with FakeEngine() as eng:
            chatterbox.tts_fn("chatterbox", "x", None, 2.0, params)
        self.assertFalse(eng.calls[0][1]["chunked"])
        self.assertEqual(params, {"chunked": False, "audio_prompt_path": "/abs/p.wav"})

    def test_speed_is_not_sent_to_the_engine(self):
        with FakeEngine() as eng:
            chatterbox.tts_fn("chatterbox", "x", None, 3.0, None)
        self.assertNotIn("speed", eng.calls[0][1])

    def test_a_relative_clip_is_found_from_the_repository_root(self):
        with tempfile.TemporaryDirectory() as root:
            os.makedirs(os.path.join(root, "voices", "chatterbox"))
            clip = os.path.join(root, "voices", "chatterbox", "a.wav")
            open(clip, "w").close()
            with mock.patch.object(chatterbox, "_ROOT", root), FakeEngine() as eng:
                chatterbox.tts_fn("chatterbox", "x", "voices/chatterbox/a.wav", 1.0, {})
                chatterbox.tts_fn("chatterbox", "x", "voices/chatterbox/missing.wav", 1.0, {})
        self.assertEqual(os.path.normpath(eng.calls[0][1]["audio_prompt_path"]), clip)
        self.assertEqual(eng.calls[1][1]["audio_prompt_path"], "voices/chatterbox/missing.wav")

    def test_the_engine_is_not_imported_until_a_request(self):
        with mock.patch.dict(sys.modules):
            for name in [n for n in sys.modules if n.startswith("tts_webui_extension")]:
                del sys.modules[name]
            import importlib

            importlib.reload(chatterbox)
            self.assertNotIn("tts_webui_extension", sys.modules)


class VoicesFnTest(unittest.TestCase):
    def test_random_first_then_the_wav_files(self):
        with tempfile.TemporaryDirectory() as d:
            for name in ("b.wav", "a.wav", "notes.txt"):
                open(os.path.join(d, name), "w").close()
            with mock.patch.object(chatterbox, "VOICES_DIR", d):
                voices = chatterbox.voices_fn("chatterbox")
        self.assertEqual(
            voices,
            [
                {"label": "Random", "value": "random"},
                {"label": "a", "value": "voices/chatterbox/a.wav"},
                {"label": "b", "value": "voices/chatterbox/b.wav"},
            ],
        )

    def test_no_voices_folder_is_just_random(self):
        with mock.patch.object(chatterbox, "VOICES_DIR", os.path.join(tempfile.gettempdir(), "no-such-voices-dir")):
            self.assertEqual(chatterbox.voices_fn("chatterbox"), [{"label": "Random", "value": "random"}])


class WiringTest(unittest.TestCase):
    def test_the_loader_finds_the_adapter_by_package_name(self):
        adapter = loader.load_adapter("tts_webui_extension.chatterbox")
        self.assertIs(adapter, chatterbox)
        self.assertEqual(adapter.MODELS, ("chatterbox",))

    def test_the_result_becomes_a_wav_in_the_server(self):
        with FakeEngine():
            result = chatterbox.tts_fn("chatterbox", "x", None, 1.0, {})
        self.assertEqual(server.result_to_wav(result)[:4], b"RIFF")


if __name__ == "__main__":
    unittest.main()
