"""The one decorator an engine needs, or none: see effects.py."""

import functools
import inspect

from .effects import (
    finish,
    model_type_of,
    package_of,
    run,
    run_generator,
)

__all__ = ["generation", "with_effects", "finish"]


def generation(model_type, *, accumulate=False):
    """Fused replacement for the nine-decorator stack.

        @generation("kokoro")
        def tts(text, voice="af_heart", **kwargs):
            return {"audio_out": (24000, audio)}

    Works on a function and on a generator function (accumulate=True saves the
    joined chunks once at the end instead of every chunk).
    """

    def decorator(fn):
        package = package_of(fn)
        if inspect.isgeneratorfunction(fn):

            @functools.wraps(fn)
            def gen_wrapper(*args, **kwargs):
                yield from run_generator(
                    fn, args, kwargs, model_type, package, accumulate=accumulate
                )

            return gen_wrapper

        @functools.wraps(fn)
        def wrapper(*args, **kwargs):
            return run(fn, args, kwargs, model_type, package)

        return wrapper

    return decorator


def with_effects(fn, model_type=None):
    """The same effects for a plain function, applied where the UI/API calls it (dictionarize).

    The model name comes from the engine package of the process unless given.
    Results that are not audio, or are already finished by a legacy stack, pass through.
    """
    package = package_of(fn)

    def name():
        return model_type or model_type_of(package or package_of())

    if inspect.isgeneratorfunction(fn):

        @functools.wraps(fn)
        def gen_wrapper(*args, **kwargs):
            yield from run_generator(
                fn, args, kwargs, name(), package or package_of(), only_audio=True
            )

        return gen_wrapper

    @functools.wraps(fn)
    def wrapper(*args, **kwargs):
        return run(fn, args, kwargs, name(), package or package_of(), only_audio=True)

    return wrapper
