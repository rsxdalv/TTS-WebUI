import json
import sys

from tts_webui.utils.audio_array_to_sha256 import audio_array_to_sha256
from tts_webui.utils.outputs.path import get_relative_output_path_ext


def _origin_package(fn):
    """The extension package whose code is being decorated, "tts_webui_extension.<name>".

    It is found when the decorator is applied (at the import of the extension's
    module): the module of the function, or else the nearest caller that lives in
    an extension. The History links a generation back to its engine with it.
    """
    try:
        names = [getattr(fn, "__module__", None) or ""]
        frame = sys._getframe(2)
        while frame is not None:
            names.append(frame.f_globals.get("__name__", ""))
            frame = frame.f_back
        for name in names:
            parts = name.split(".")
            if len(parts) >= 2 and parts[0] == "tts_webui_extension":
                return ".".join(parts[:2])
    except Exception:
        pass
    return None


def _add_metadata(result_dict, kwargs, package=None):
    result_dict["metadata"] = {
        "_version": "0.0.1",
        "_hash_version": "0.0.2",
        **kwargs,
        # Where it was made, for the History's link back. Only new generations have it.
        **({"_source": {"package": package}} if package else {}),
        "outputs": None,
        "date": str(result_dict["date"]),
        "hash": audio_array_to_sha256(result_dict["audio_out"][1]),
        # **result_dict,
    }
    return result_dict


def _save_metadata_to_result(result_dict, kwargs):
    path = get_relative_output_path_ext(result_dict, ".json")
    print("Saving metadata to", path)

    metadata = result_dict["metadata"]

    with open(path, "w") as outfile:
        json.dump(
            metadata,
            outfile,
            indent=2,
            skipkeys=True,
            default=lambda o: f"<<non-serializable: {type(o).__qualname__}>>",
        )

    return result_dict


def decorator_save_metadata(fn):
    package = _origin_package(fn)

    def wrapper(*args, **kwargs):
        result_dict = fn(*args, **kwargs)
        result_dict = _add_metadata(result_dict, kwargs, package)
        return _save_metadata_to_result(result_dict, kwargs)

    return wrapper


def decorator_save_metadata_generator(fn):
    package = _origin_package(fn)

    def wrapper(*args, **kwargs):
        for result_dict in fn(*args, **kwargs):
            if result_dict is None:
                continue
            result_dict = _add_metadata(result_dict, kwargs, package)
            yield result_dict
        _save_metadata_to_result(result_dict, kwargs)

    return wrapper
