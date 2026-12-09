"""tts_webui.generation: the effects that used to be a nine-decorator stack."""

import hashlib
import json
import os

import numpy as np
import pytest

from tts_webui.generation import generation, models, with_effects

SR = 24000


def audio(n=2400, v=0.1):
    return np.full(n, v, dtype=np.float32)


@pytest.fixture(autouse=True)
def in_tmp(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    monkeypatch.setenv("TTS_WEBUI_EXTENSION_PACKAGE", "tts_webui_extension.fake")
    return tmp_path


def folders(root):
    return sorted(p for p in (root / "outputs").iterdir())


def read_meta(folder):
    return json.loads(next(folder.glob("*.json")).read_text())


@pytest.mark.unit
def test_fused_decorator_writes_the_legacy_folder(in_tmp):
    @generation("fake")
    def tts(text, seed=1, **kwargs):
        return {"audio_out": (SR, audio())}

    r = tts(text="Hello there.", seed=1)
    (folder,) = folders(in_tmp)
    assert folder.name.endswith("__fake__Hello_there_")
    assert (folder / (folder.name + ".wav")).exists()
    meta = read_meta(folder)
    # same fields in the same order as decorator_save_metadata
    assert list(meta) == ["_version", "_hash_version", "text", "seed", "_source", "outputs", "date", "hash"]
    assert meta["hash"] == hashlib.sha256(audio().tobytes()).hexdigest()
    assert r["folder_root"] == os.path.join("outputs", folder.name)


@pytest.mark.unit
def test_plain_function_at_the_boundary_gets_the_same_effects(in_tmp):
    def tts(text, **kwargs):
        return {"audio_out": (SR, audio()), "tokens": "x"}

    r = with_effects(tts)(text="Hello there.", outputs={"ignored": 1})
    (folder,) = folders(in_tmp)
    assert "fake" in folder.name  # from TTS_WEBUI_EXTENSION_PACKAGE
    assert "outputs" in read_meta(folder) and read_meta(folder)["outputs"] is None
    assert r["tokens"] == "x"


@pytest.mark.unit
def test_non_audio_results_pass_through(in_tmp):
    out = with_effects(lambda text: {"tokens": "a b"})(text="hi")
    assert out == {"tokens": "a b"}
    assert not (in_tmp / "outputs").exists()


@pytest.mark.unit
def test_a_legacy_stack_is_not_saved_twice(in_tmp):
    from tts_webui.decorators import (
        decorator_add_base_filename,
        decorator_add_date,
        decorator_add_model_type,
        decorator_save_metadata,
        decorator_save_wav,
    )

    @decorator_save_metadata
    @decorator_save_wav
    @decorator_add_model_type("fake")
    @decorator_add_base_filename
    @decorator_add_date
    def legacy(text, **kwargs):
        return {"audio_out": (SR, audio())}

    with_effects(legacy)(text="Hello there.")
    assert len(folders(in_tmp)) == 1


@pytest.mark.unit
def test_type_is_only_passed_to_functions_that_ask(in_tmp):
    seen = {}

    @generation("fake")
    def wants(text, _type, **kwargs):
        seen["wants"] = _type
        return {"audio_out": (SR, audio())}

    @generation("fake")
    def plain(text):
        seen["plain"] = True
        return {"audio_out": (SR, audio())}

    wants(text="a")
    plain(text="b")
    assert seen == {"wants": "fake", "plain": True}


@pytest.mark.unit
def test_engine_data_hooks(in_tmp):
    wrote = []

    @generation("fake")
    def tts(text, **kwargs):
        return {
            "audio_out": (SR, audio()),
            "title": "my model name",
            "metadata_extra": {"models": {"a": 1}},
            "artifacts": {".npz": lambda path, meta: wrote.append((path, meta["models"]))},
        }

    tts(text="ignored for the folder name")
    (folder,) = folders(in_tmp)
    assert folder.name.endswith("__fake__my_model_name")
    assert read_meta(folder)["models"] == {"a": 1}
    assert wrote and wrote[0][0].endswith(".npz") and wrote[0][1] == {"a": 1}


@pytest.mark.unit
def test_generator_saves_every_chunk_by_default(in_tmp):
    @generation("fake")
    def tts(text, **kwargs):
        for i in range(2):
            yield {"audio_out": (SR, audio(v=0.1 * (i + 1)))}

    chunks = list(tts(text="two parts"))
    assert len(chunks) == 2
    assert all("folder_root" in c for c in chunks)


@pytest.mark.unit
def test_accumulated_generator_saves_the_joined_audio_once(in_tmp):
    @generation("fake", accumulate=True)
    def tts(text, **kwargs):
        for i in range(3):
            yield {"audio_out": (SR, audio(100, 0.1 * (i + 1)))}

    chunks = list(tts(text="three parts"))
    assert len(chunks) == 3
    (folder,) = folders(in_tmp)
    joined = np.concatenate([audio(100, 0.1 * (i + 1)) for i in range(3)])
    assert read_meta(folder)["hash"] == hashlib.sha256(joined.tobytes()).hexdigest()


@pytest.mark.unit
def test_dictionarize_applies_the_effects(in_tmp):
    from tts_webui.decorators import dictionarize

    class Box:  # the stand-in for a gradio component
        pass

    text, audio_out, tokens = Box(), Box(), Box()

    def tts(text, **kwargs):
        return {"audio_out": (SR, audio()), "tokens": "t"}

    call = dictionarize(
        fn=tts,
        inputs={text: "text"},
        outputs={"audio_out": audio_out, "tokens": tokens, "folder_root": Box()},
    )
    out = call["fn"]("Hello there.")
    assert out[audio_out][0] == SR
    assert len(folders(in_tmp)) == 1


@pytest.mark.unit
def test_models_list_and_unload():
    from tts_webui.utils.manage_model_state import manage_model_state

    @manage_model_state("fake_ns")
    def get_model(model_name):
        return object()

    get_model("m1")
    assert {"namespace": "fake_ns", "model_name": "m1"} in models.loaded()
    models.unload("fake_ns")
    assert all(m["namespace"] != "fake_ns" for m in models.loaded())


@pytest.mark.unit
def test_models_routes():
    from fastapi import FastAPI
    from fastapi.testclient import TestClient

    from tts_webui.utils.manage_model_state import manage_model_state

    @manage_model_state("fake_ns2")
    def get_model(model_name):
        return object()

    app = FastAPI()
    models.register(app)
    c = TestClient(app)
    get_model("m")
    assert {"namespace": "fake_ns2", "model_name": "m"} in c.get("/models").json()
    r = c.post("/models/unload", json={"namespace": "fake_ns2"}).json()
    assert r["unloaded"] and all(m["namespace"] != "fake_ns2" for m in r["loaded"])
