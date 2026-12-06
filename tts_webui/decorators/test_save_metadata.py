"""The saved metadata says which extension made the generation ("_source").

Run it by path, from the repo root: python tts_webui/decorators/test_save_metadata.py
(not with -m: importing the package would load every decorator, and numpy). The
module under test is loaded from its file with its two helpers stubbed.
"""

import importlib.util
import pathlib
import sys
import types
import unittest

_FILE = pathlib.Path(__file__).with_name("decorator_save_metadata.py")


def _load():
    saved = {}
    stubs = {
        "tts_webui": types.ModuleType("tts_webui"),
        "tts_webui.utils": types.ModuleType("tts_webui.utils"),
        "tts_webui.utils.audio_array_to_sha256": types.ModuleType(
            "tts_webui.utils.audio_array_to_sha256"
        ),
        "tts_webui.utils.outputs": types.ModuleType("tts_webui.utils.outputs"),
        "tts_webui.utils.outputs.path": types.ModuleType(
            "tts_webui.utils.outputs.path"
        ),
    }
    stubs["tts_webui.utils.audio_array_to_sha256"].audio_array_to_sha256 = lambda a: (
        "hash"
    )
    stubs["tts_webui.utils.outputs.path"].get_relative_output_path_ext = lambda r, e: (
        "x" + e
    )
    for name, mod in stubs.items():
        saved[name] = sys.modules.get(name)
        sys.modules[name] = mod
    try:
        spec = importlib.util.spec_from_file_location("save_metadata_under_test", _FILE)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        return module
    finally:
        for name, old in saved.items():
            if old is None:
                sys.modules.pop(name, None)
            else:
                sys.modules[name] = old


def _decorate_in(module_name, decorator, written):
    """Applies the decorator to a function in a module of that name, as an extension's import does."""
    mod = types.ModuleType(module_name)
    mod.decorator = decorator
    mod.written = written
    exec(
        "@decorator\n"
        "def tts(text, _type='demo'):\n"
        "    return {'date': 'd', 'audio_out': (24000, [0.0])}\n",
        mod.__dict__,
    )
    return mod.tts


class SourceTest(unittest.TestCase):
    def setUp(self):
        self.m = _load()
        self.written = []
        self.m._save_metadata_to_result = lambda result, kwargs: result

    def test_an_extension_function_names_its_package(self):
        tts = _decorate_in(
            "tts_webui_extension.kokoro.main",
            self.m.decorator_save_metadata,
            self.written,
        )
        meta = tts(text="hi")["metadata"]
        self.assertEqual(meta["_source"], {"package": "tts_webui_extension.kokoro"})
        # The legacy fields are all still there, in the legacy order around it.
        keys = list(meta)
        self.assertEqual(keys[:2], ["_version", "_hash_version"])
        self.assertEqual(keys[-3:], ["outputs", "date", "hash"])

    def test_the_caller_is_found_when_the_function_is_elsewhere(self):
        # A decorator applied from inside an extension module, to a function of the core.
        mod = types.ModuleType("tts_webui_extension.chatterbox.main")
        mod.decorator = self.m.decorator_save_metadata
        mod.inner = lambda **kw: {"date": "d", "audio_out": (24000, [0.0])}
        exec("tts = decorator(inner)", mod.__dict__)
        self.assertEqual(
            mod.tts(text="hi")["metadata"]["_source"],
            {"package": "tts_webui_extension.chatterbox"},
        )

    def test_other_code_gets_no_source(self):
        tts = _decorate_in("some_script", self.m.decorator_save_metadata, self.written)
        self.assertNotIn("_source", tts(text="hi")["metadata"])

    def test_generators_name_their_package_too(self):
        mod = types.ModuleType("tts_webui_extension.mms.main")
        mod.decorator = self.m.decorator_save_metadata_generator
        exec(
            "@decorator\n"
            "def tts(text):\n"
            "    yield {'date': 'd', 'audio_out': (24000, [0.0])}\n",
            mod.__dict__,
        )
        out = list(mod.tts(text="hi"))
        self.assertEqual(
            out[0]["metadata"]["_source"], {"package": "tts_webui_extension.mms"}
        )


if __name__ == "__main__":
    unittest.main()
