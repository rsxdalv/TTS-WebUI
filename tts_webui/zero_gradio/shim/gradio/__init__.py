"""A stand-in for the `gradio` package: records, does not render.

Put this folder in front of site-packages (PYTHONPATH) and an extension's
`import gradio as gr` code runs unchanged. Instead of building Gradio's server and
Svelte page, the calls below build a plain description of the UI:

    components   one entry per gr.Textbox / gr.Row / ... with its props
    layout       the nesting made by `with gr.Row():` blocks
    dependencies the event wiring: .click(fn, inputs, outputs, api_name).then(...)

The result has the shape of Gradio 5's `/config` (version, components, layout,
dependencies), so a renderer written for Gradio's config reads it too. The python
functions stay here; see tts_webui/zero_gradio/shim_harness.py for the HTTP side.

Scope: what the Kokoro tab and the tts_webui helpers around it use. Everything else
raises AttributeError by name, which is the list of what is missing
(documentation/core-rewrite/ZERO-GRADIO.md).
"""

from __future__ import annotations

import contextvars
import inspect
import itertools
import os
import re
import threading
from typing import Any, Callable

__version__ = "0.0.0-shim"

# ---------------------------------------------------------------- build state

_lock = threading.RLock()
_stack: list["_Container"] = []  # the open `with gr.X():` blocks while building
_current_blocks: "Blocks | None" = None


def _blocks() -> "Blocks | None":
    return _current_blocks


# ----------------------------------------------------- per-call runtime channel
# serve.py sets this while a handler runs; gr.Info and gr.Progress write to it.
_events: contextvars.ContextVar[Callable[[dict], None] | None] = contextvars.ContextVar(
    "shim_events", default=None
)


def _emit(event: dict) -> None:
    sink = _events.get()
    if sink:
        sink(event)


def Info(message, duration=None, **_):
    print("[info]", message)
    _emit({"type": "info", "level": "info", "message": str(message)})


def Warning(message, duration=None, **_):
    print("[warning]", message)
    _emit({"type": "info", "level": "warning", "message": str(message)})


class Error(Exception):
    def __init__(self, message="Error", *a, **k):
        super().__init__(message)


class Progress:
    """gr.Progress(): callable(fraction, desc=...) and .tqdm(iterable)."""

    def __init__(self, track_tqdm: bool = False):
        pass

    def __call__(self, progress=None, desc=None, total=None, unit="steps", **_):
        if isinstance(progress, tuple):
            done, of = progress
            progress = (done / of) if of else None
        _emit({"type": "progress", "fraction": progress, "desc": desc})
        return progress

    def tqdm(self, iterable, desc=None, total=None, **_):
        items = (
            list(iterable)
            if total is None and not hasattr(iterable, "__len__")
            else iterable
        )
        n = total or len(items)
        for i, x in enumerate(items):
            self(i / n if n else None, desc=desc)
            yield x


def update(**kwargs) -> dict:
    return {"__type__": "update", **kwargs}


# ----------------------------------------------------------------- components


class _Block:
    """Base: an id, a type name and the props the caller passed."""

    _type = "block"
    # props Gradio's /config has for a component that the caller did not pass (its constructor defaults), which the
    # renderer reads: a Button with no variant is a secondary one, not a primary one. Kept out of `props`, so a component a
    # handler returns still changes only what the handler passed (as_update).
    _config_defaults: dict = {}

    def __init__(self, **props):
        b = _blocks()
        with _lock:
            self._id = b._next_id() if b else -1
        self.props = props
        self._registered = b is not None
        if b is not None:
            b.components[self._id] = self
            parent = _stack[-1] if _stack else b
            parent.children.append(self)
            self.children: list[_Block] = []

    # `with gr.Row():`
    def __enter__(self):
        _stack.append(self)  # type: ignore[arg-type]
        return self

    def __exit__(self, *exc):
        _stack.pop()
        return False

    def to_config(self) -> dict:
        return {
            "id": self._id,
            "type": self._type,
            "props": _jsonable(_config_props({**self._config_defaults, **_clean(self.props)})),
        }

    def as_update(self) -> dict:
        """A component returned from a handler means: change these props."""
        return {"__type__": "update", **_jsonable(_clean(self.props))}

    def __hash__(self):
        return id(self)


class _Container(_Block):
    pass


def _clean(props: dict) -> dict:
    out = dict(props)
    if "choices" in out and out["choices"] is not None:
        out["choices"] = [
            list(c) if isinstance(c, (tuple, list)) else [c, c] for c in out["choices"]
        ]
    return out


# props Gradio stores as a list when the caller passed one string
_LIST_PROPS = ("elem_classes", "sources")


def _config_props(props: dict) -> dict:
    """What Gradio's /config holds for the props a caller passed: a prop that is None is left out, and a string given for a
    list prop is a one-item list. (as_update keeps None: a handler that returns gr.Dropdown(value=None) means "set it to None".)"""
    out = {k: v for k, v in props.items() if v is not None}
    for k in _LIST_PROPS:
        if isinstance(out.get(k), str):
            out[k] = [out[k]]
    return out


def _jsonable(x):
    try:
        import numpy as np  # noqa: PLC0415

        if isinstance(x, np.generic):
            return x.item()
    except Exception:  # noqa: BLE001
        pass
    if isinstance(x, dict):
        return {str(k): _jsonable(v) for k, v in x.items()}
    if isinstance(x, (list, tuple, set)):
        return [_jsonable(v) for v in x]
    if isinstance(x, (str, int, float, bool)) or x is None:
        return x
    if isinstance(x, _Block):
        return {"__component__": x._id}
    return str(x)


def _component(name: str, container: bool = False, default_props: dict | None = None):
    base = _Container if container else _Block
    return type(
        name,
        (base,),
        {
            "_type": name.lower(),
            "__init__": lambda self, *a, **kw: base.__init__(
                self, **_positional(name, a, kw, default_props or {})
            ),
        },
    )


# the first positional argument of the components that take one
_FIRST_ARG = {
    "Markdown": "value",
    "HTML": "value",
    "Textbox": "value",
    "Number": "value",
    "Checkbox": "value",
    "Dropdown": "choices",
    "Radio": "choices",
    "Button": "value",
    "Slider": "minimum",
    "Accordion": "label",
    "Audio": "value",
    "File": "value",
    "JSON": "value",
    "Tab": "label",
}


def _positional(name, args, kw, defaults):
    kw = {**defaults, **kw}
    if args:
        # Gradio turns positional arguments into keywords and lets them win over a keyword of the same name
        # (blocks.updateable): gr.Button("A", value="B") is "A", which InterruptButton(value="Interrupt") relies on
        kw[_FIRST_ARG.get(name, "value")] = args[0]
    return kw


_Markdown = _component("Markdown")


class Markdown(_Markdown):
    """Gradio runs inspect.cleandoc on a Markdown value, so the indentation of a
    triple-quoted string in the extension's source does not turn it into code."""

    def __init__(self, *a, **kw):
        super().__init__(*a, **kw)
        v = self.props.get("value")
        if isinstance(v, str):
            import inspect  # noqa: PLC0415

            self.props["value"] = inspect.cleandoc(v)


HTML = _component("HTML")
Textbox = _component("Textbox")
Number = _component("Number")
Checkbox = _component("Checkbox")
Dropdown = _component("Dropdown")
Radio = _component("Radio")
Slider = _component("Slider")
Audio = _component("Audio")
# an upload: the page sends the file to the harness first, then the call carries its FileData ({path, ...}), which becomes
# the path the extension's function gets (see _from_wire); file_count is in Gradio's /config for it, so the renderer reads it
File = _component("File", default_props={"file_count": "single"})
JSON = _component("JSON")
Button = _component("Button")
Button._config_defaults = {"variant": "secondary", "size": "lg"}
Row = _component("Row", container=True)
Column = _component("Column", container=True)
Group = _component("Group", container=True)
Accordion = _component("Accordion", container=True)
Tab = _component("Tab", container=True)
Tab._type = "tabitem"  # what Gradio 5 calls it in /config
TabItem = Tab  # gradio's old name for Tab
Tabs = _component("Tabs", container=True)


# ------------------------------------------------------------------- events


class _Dependency:
    def __init__(self, blocks: "Blocks", dep: dict):
        self._blocks = blocks
        self._dep = dep

    def then(self, fn=None, inputs=None, outputs=None, api_name=None, **kw):
        return self._blocks._add(
            fn, inputs, outputs, api_name, [(None, "then")], after=self._dep["id"], **kw
        )

    def success(self, fn=None, inputs=None, outputs=None, api_name=None, **kw):
        return self._blocks._add(
            fn,
            inputs,
            outputs,
            api_name,
            [(None, "success")],
            after=self._dep["id"],
            only_success=True,
            **kw,
        )


def _listener(event: str):
    def method(self, fn=None, inputs=None, outputs=None, api_name=None, **kw):
        b = _blocks()
        if b is None:
            raise RuntimeError("an event listener outside gr.Blocks()")
        return b._add(fn, inputs, outputs, api_name, [(self._id, event)], **kw)

    return method


for _ev in ("click", "change", "input", "submit", "select", "blur", "focus", "upload"):
    setattr(_Block, _ev, _listener(_ev))


# ------------------------------------------------------------------- Blocks


class Blocks(_Container):
    _type = "blocks"

    def __init__(self, *, title="Gradio", **_):
        self.props = {}
        self.title = title
        self.components: dict[int, _Block] = {}
        self.children: list[_Block] = []
        self.dependencies: list[dict] = []
        self.fns: dict[int, Callable] = {}
        self.dict_inputs: dict[int, bool] = {}
        self._counter = itertools.count(1)
        self._api_names: dict[str, int] = {}
        self._id = 0

    def _next_id(self) -> int:
        return next(self._counter)

    def __enter__(self):
        global _current_blocks
        # A `with gr.Blocks():` inside another one (cosyvoice builds each sub-tab that way) is transparent in Gradio: its
        # components and events belong to the outer Blocks, under whatever container is open. Leave the outer one current.
        self._nested = _current_blocks is not None and _current_blocks is not self
        if not self._nested:
            _current_blocks = self
        return self

    def __exit__(self, *exc):
        global _current_blocks
        if not getattr(self, "_nested", False):
            _current_blocks = None
        return False

    def launch(self, *a, **k):  # the real one starts a server
        raise RuntimeError("shim: use serve.py to serve a Blocks")

    def close(self):
        pass

    def _unique(self, name: str) -> str:
        n = self._api_names.get(name, 0)
        self._api_names[name] = n + 1
        return name if n == 0 else f"{name}_{n}"

    def _add(
        self,
        fn,
        inputs,
        outputs,
        api_name,
        targets,
        after=None,
        only_success=False,
        **kw,
    ):
        def ids(x):
            if x is None:
                return [], False
            if isinstance(x, _Block):
                return [x._id], False
            if isinstance(x, (set, frozenset)):
                return [c._id for c in x], True
            return [c._id for c in x], False

        in_ids, as_dict = ids(inputs)
        out_ids, _ = ids(outputs)
        dep_id = len(self.dependencies)
        if api_name is False:
            name = None
        else:
            derived = (getattr(fn, "__name__", None) or type(fn).__name__ if fn is not None else "fn").replace("<lambda>", "lambda")
            # Gradio drops what is not a word character, space or hyphen from a name it derives ("a.b!" is "ab")
            name = self._unique(api_name or re.sub(r"[^\w\s-]", "", derived))  # a callable object (chatterbox's Pipeline) is named by its class, as Gradio does
        dep = {
            "id": dep_id,
            "api_name": name,
            "targets": [list(t) for t in targets],
            "inputs": in_ids,
            "outputs": out_ids,
            "backend_fn": fn is not None,
            "js": None,
            "trigger_after": after,
            "trigger_only_on_success": only_success,
            "show_progress": kw.get("show_progress", "full"),
            "queue": True,
        }
        self.dependencies.append(dep)
        if fn is not None:
            self.fns[dep_id] = fn
            self.dict_inputs[dep_id] = as_dict
        return _Dependency(self, dep)

    # -------------------------------------------------------------- the schema
    def config(self, root: str = "") -> dict:
        # Gradio wraps a run of Tab siblings that are not inside a gr.Tabs in a `tabs` component of its own; so does this
        extra: list[dict] = []
        next_id = [max(self.components, default=0) + 1]

        def kids(parent_type: str, items: list) -> list:
            out: list[dict] = []
            run: list[dict] = []

            def flush():
                if run:
                    wid = next_id[0]
                    next_id[0] += 1
                    extra.append({"id": wid, "type": "tabs", "props": {}})
                    out.append({"id": wid, "children": list(run)})
                    run.clear()

            for x in items:
                n = node(x)
                if x._type == "tabitem" and parent_type != "tabs":
                    run.append(n)
                else:
                    flush()
                    out.append(n)
            flush()
            return out

        def node(c: _Block) -> dict:
            d: dict = {"id": c._id}
            ch = getattr(c, "children", None)
            if ch:
                d["children"] = kids(c._type, ch)
            return d

        layout = {"id": 0, "children": kids("blocks", self.children)}
        return {
            "version": __version__,
            "api_prefix": "/gradio_api",
            "title": self.title,
            "root": root,
            "components": [c.to_config() for c in self.components.values()] + extra,
            "layout": layout,
            "dependencies": self.dependencies,
        }


# ------------------------------------------------------------ calling a handler


def run_dependency(blocks: Blocks, dep_id: int, data: list) -> list:
    """Call the python fn of one dependency with the values the page sent, and
    return one value per output component (Gradio's call-API result shape)."""
    dep = blocks.dependencies[dep_id]
    fn = blocks.fns.get(dep_id)
    if fn is None:
        return [None] * len(dep["outputs"])
    # what a file component sent (FileData) becomes the path the function takes; the others pass through
    data = [
        _from_wire(blocks.components.get(i), v) for i, v in zip(dep["inputs"], data)
    ] + list(data[len(dep["inputs"]) :])
    if blocks.dict_inputs.get(dep_id):
        comps = {c: v for c, v in zip(dep["inputs"], data)}
        result = fn({blocks.components[i]: v for i, v in comps.items()})
    else:
        result = fn(*data[: len(dep["inputs"])])
    if inspect.isgenerator(result):  # keep the last yield, like a final value
        last = None
        for last in result:
            pass
        result = last
    return _post(blocks, dep, result)


def _post(blocks: Blocks, dep: dict, result: Any) -> list:
    outs = dep["outputs"]
    if not outs:
        return []
    if isinstance(result, dict) and any(isinstance(k, _Block) for k in result):
        by_id = {k._id: v for k, v in result.items() if isinstance(k, _Block)}
        values = [by_id.get(i, {"__type__": "update"}) for i in outs]
    elif len(outs) == 1:
        values = [result]
    else:
        values = list(result)
    return [_to_wire(blocks.components.get(i), v) for i, v in zip(outs, values)]


# set by the harness: is this path a file its upload route stored? The page names the file by path, so without the check
# a call could hand the function any path on the machine.
upload_check: Callable[[str], bool] | None = None


def _audio_input(comp: "_Block", v: Any):
    """An `audio` input as the function takes it: the path for type="filepath", else (sample_rate, samples). The page may
    name only a file its upload route stored or one this process made, or send back the component's own default."""
    if isinstance(v, str) and v == comp.props.get("value"):
        path = v
    else:
        path = v.get("path") if isinstance(v, dict) else None
        if not isinstance(path, str) or not path:
            raise ValueError("an audio input must be the FileData an upload returned")
        if upload_check is None or not upload_check(path):
            raise ValueError("that file was not uploaded to this page")
    if comp.props.get("type") == "filepath":
        return path
    return _read_audio(path)


def _read_audio(path: str):
    """(sample_rate, samples) like Gradio's type="numpy": 16-bit integers, (n,) for mono and (n, channels) otherwise."""
    import wave

    import numpy as np

    try:
        with wave.open(path, "rb") as w:
            if w.getsampwidth() == 2:
                data = np.frombuffer(w.readframes(w.getnframes()), dtype="<i2").copy()
                if w.getnchannels() > 1:
                    data = data.reshape(-1, w.getnchannels())
                return w.getframerate(), data
    except (wave.Error, EOFError):
        pass
    try:
        import soundfile  # noqa: PLC0415
    except ImportError:
        raise ValueError("only 16-bit WAV audio can be read here") from None
    data, rate = soundfile.read(path, dtype="int16")
    return rate, data


def _from_wire(comp: "_Block | None", v: Any):
    """A call's input as the function takes it. `file` and `audio` components change: FileData -> its path (a list of
    paths for file_count="multiple") or, for audio, its samples, and only for a path the upload route stored."""
    if comp is not None and comp._type == "audio" and v is not None:
        return _audio_input(comp, v)
    if comp is None or comp._type != "file" or v is None:
        return v
    items = v if isinstance(v, list) else [v]
    paths = []
    for f in items:
        path = (
            f.get("path") if isinstance(f, dict) else f if isinstance(f, str) else None
        )
        if not isinstance(path, str) or not path:
            raise ValueError("a file input must be the FileData an upload returned")
        if upload_check is None or not upload_check(path):
            raise ValueError("that file was not uploaded to this page")
        paths.append(path)
    if comp.props.get("file_count") == "multiple":
        return paths
    return paths[0] if paths else None


def _to_wire(comp: "_Block | None", v: Any):
    if isinstance(v, _Block):
        v = v.as_update()
    if isinstance(v, dict) and v.get("__type__") == "update":
        # gr.Audio(value=path), a picked voice say: the page needs a file it can play and send back
        value = v.get("value")
        if comp is not None and comp._type == "audio" and isinstance(value, str):
            if os.path.isfile(value):
                return {**v, "value": _audio_file(value)}
        return v
    if comp is not None and comp._type == "audio" and v is not None:
        return _audio_file(v)
    return _jsonable(v)


# set by serve.py: where generated audio goes, and how to name it
audio_sink: Callable[[bytes, str], dict] | None = None


def _audio_file(v) -> dict:
    """(sample_rate, ndarray) or a path -> a file the page can fetch."""
    import io
    import wave

    import numpy as np

    if isinstance(v, (tuple, list)) and len(v) == 2 and not isinstance(v[0], str):
        sr, arr = v
        arr = np.asarray(arr)
        if arr.dtype.kind == "f":
            arr = (np.clip(arr, -1, 1) * 32767).astype("<i2")
        arr = arr.astype("<i2", copy=False)
        buf = io.BytesIO()
        with wave.open(buf, "wb") as w:
            w.setnchannels(1 if arr.ndim == 1 else arr.shape[1])
            w.setsampwidth(2)
            w.setframerate(int(sr))
            w.writeframes(arr.tobytes())
        data, name = buf.getvalue(), "audio.wav"
    else:
        with open(v, "rb") as f:
            data = f.read()
        name = str(v).replace("\\", "/").rsplit("/", 1)[-1]
    if audio_sink is None:
        raise RuntimeError("shim: no audio sink (serve.py sets it)")
    return audio_sink(data, name)


def __getattr__(name: str):
    # Everything the shim does not have, by name: this error is the gap list.
    raise AttributeError(
        f"gradio shim has no {name!r} (add it to tts_webui/zero_gradio/shim/gradio)"
    )
