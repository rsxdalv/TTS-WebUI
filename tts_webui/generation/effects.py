"""What happens around a generation, in one place.

Every engine used to stack nine decorators (seed, metadata, wav, model type,
filename, date, log, timer, plus the two extension hooks) around its generate
function. All of them are a function of three things only:

    the parameters the call got  (kwargs)
    the result the engine made   ({"audio_out": (sr, array), ...})
    the name of the model        ("kokoro")

so this module takes those three and does the lot. Two doors lead to it:

    @generation("kokoro")      one line on the engine's function    (fused)
    dictionarize(fn, ...)      the UI/API call boundary applies it, the engine
                               function stays plain                 (invisible)

An engine says anything engine-specific with data in its result, not wrappers:

    result["title"]           text for the folder name when "text" is not the prompt
    result["metadata_extra"]  more fields for the metadata JSON
    result["artifacts"]       {".npz": fn(path, metadata)} extra files in the folder
    result["long"]            True adds "_long" to the folder name
"""

import inspect
import os
from datetime import datetime

from tts_webui.decorators.decorator_add_base_filename import (
    _add_filename,
    _make_dirs,
)
from tts_webui.decorators.decorator_save_metadata import (
    _add_metadata,
    _save_metadata_to_result,
)
from tts_webui.decorators.decorator_save_wav import _save_wav
from tts_webui.generation import models
from tts_webui.utils.log_generation import middleware_log_generation
from tts_webui.utils.timer_seed_contexts import Seed, Timer

PACKAGE_ENV = "TTS_WEBUI_EXTENSION_PACKAGE"


def package_of(fn=None):
    """"tts_webui_extension.<name>" for the engine that owns fn, else the one this process runs."""
    parts = (getattr(fn, "__module__", None) or "").split(".")
    if len(parts) >= 2 and parts[0] == "tts_webui_extension":
        return ".".join(parts[:2])
    env = os.environ.get(PACKAGE_ENV, "")
    parts = env.split(".")
    if len(parts) >= 2 and parts[0] == "tts_webui_extension":
        return ".".join(parts[:2])
    return None


def model_type_of(package):
    """"tts_webui_extension.kokoro" -> "kokoro"."""
    return package.split(".")[-1] if package else "unknown"


def is_finished(result):
    return isinstance(result, dict) and "folder_root" in result and "metadata" in result


def is_audio(result):
    return isinstance(result, dict) and result.get("audio_out") is not None


def finish(result, kwargs, model_type, package=None, *, makedirs=True, save=True):
    """date, folder name, wav, metadata JSON and extra files, for one result. Mutates and returns it."""
    result["date"] = datetime.now()
    named = {**kwargs, "_type": model_type}
    if result.get("title") is not None:
        named["text"] = result["title"]
    _add_filename(named, result)
    if makedirs:
        _make_dirs(result)
    if not save:
        return result
    _save_wav(result)
    params = {k: v for k, v in kwargs.items() if k not in ("_type", "outputs")}
    _add_metadata(result, params, package)
    result["metadata"].update(result.get("metadata_extra") or {})
    for ext, write in (result.get("artifacts") or {}).items():
        from tts_webui.utils.outputs.path import get_relative_output_path_ext

        write(get_relative_output_path_ext(result, ext), result["metadata"])
    _save_metadata_to_result(result, params)
    return result


def _accepts(fn, name):
    try:
        params = inspect.signature(fn).parameters
    except (TypeError, ValueError):
        return False
    return name in params


def _call(fn, args, kwargs, model_type):
    # The old stack injected _type into every call; only ace_step reads it.
    if _accepts(fn, "_type"):
        kwargs = {**kwargs, "_type": model_type}
    return fn(*args, **kwargs)


def run(fn, args, kwargs, model_type, package, *, seed=True, only_audio=False):
    """Call fn once with the effects around it. A plain result of fn is returned as it is when only_audio."""
    models.touch()
    middleware_log_generation({**kwargs, "_type": model_type})
    use_seed = seed and (not only_audio or "seed" in kwargs)
    with Seed(int(kwargs.get("seed", -1))) if use_seed else _nullcontext():
        with Timer():
            result = _call(fn, args, kwargs, model_type)
    if only_audio and (not is_audio(result) or is_finished(result)):
        return result
    return finish(result, kwargs, model_type, package)


def run_generator(fn, args, kwargs, model_type, package, *, seed=True, accumulate=False, only_audio=False):
    """Generator form. Every yielded chunk is finished, or with accumulate the chunks are joined and saved once at the end."""
    import numpy as np

    models.touch()
    middleware_log_generation({**kwargs, "_type": model_type})
    save_each = (not accumulate) or bool(kwargs.get("generator_save_each", False))
    use_seed = seed and (not only_audio or "seed" in kwargs)
    chunks, last = [], None
    with Seed(int(kwargs.get("seed", -1))) if use_seed else _nullcontext():
        with Timer():
            for result in _call(fn, args, kwargs, model_type):
                if result is None:
                    continue
                if only_audio and (not is_audio(result) or is_finished(result)):
                    yield result
                    continue
                if save_each:
                    yield finish(result, kwargs, model_type, package)
                    continue
                # accumulated: one folder for the whole run, named by its first chunk
                if last is None:
                    finish(result, kwargs, model_type, package, makedirs=False, save=False)
                else:
                    for k in ("date", "filename", "folder_root"):
                        result[k] = last[k]
                chunks.append(result["audio_out"][1])
                last = result
                yield result
    if not save_each and last is not None:
        sr = last["audio_out"][0]
        whole = {**last, "audio_out": (sr, np.concatenate(chunks))}
        _make_dirs(whole)
        _save_wav(whole)
        params = {k: v for k, v in kwargs.items() if k not in ("_type", "outputs")}
        _add_metadata(whole, params, package)
        whole["metadata"].update(whole.get("metadata_extra") or {})
        _save_metadata_to_result(whole, params)


class _nullcontext:
    def __enter__(self):
        return None

    def __exit__(self, *exc):
        return False
