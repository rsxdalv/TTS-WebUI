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
            if callable(self.props.get("value")) and not isinstance(
                self.props["value"], (type, _Block)
            ):
                self._value_from_function(b)

    def _value_from_function(self, b: "Blocks") -> None:
        """Gradio calls a function given as `value=` once, for the first value, and again whenever the page loads; with `every=` it
        also adds a Timer and calls it on each tick. Here: the first value now, a `load` event (and the Timer's `tick`) to the same function."""
        fn = self.props["value"]
        every = self.props.pop("every", None)
        try:
            self.props["value"] = fn()
        except Exception:  # noqa: BLE001 - a value that needs a running model is None until the page loads it
            self.props["value"] = None
        targets = [(None, "load")]
        if every:
            timer = Timer(value=every, active=True)
            targets = [(timer._id, "tick"), (0, "load")]
        b._pending_loads.append(
            (fn, self, targets)
        )  # Gradio adds these when the Blocks closes, after every other event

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
            "props": _jsonable(
                _config_props(
                    _typed_props(
                        self._type, {**self._config_defaults, **_clean(self.props)}
                    )
                )
            ),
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


def _typed_props(kind: str, props: dict) -> dict:
    if kind == "dataframe":
        props = {
            **props,
            **{
                k: [props[k], "dynamic"]
                for k in ("row_count", "col_count")
                if isinstance(props.get(k), int)
            },
        }
        if props.get("value") is not None:
            return {
                **props,
                "value": _dataframe_value(props["value"], props.get("headers")),
            }
    if kind == "label" and props.get("value") is not None:
        return {**props, "value": _label_value(props["value"])}
    return props


# props Gradio stores as a list when the caller passed one string
_LIST_PROPS = ("elem_classes", "sources")


def _dataframe_value(v, headers=None, ncols=None):
    """A Dataframe's value as /config holds it: {headers, data, metadata}."""
    if isinstance(v, dict) and "data" in v:
        return {
            "headers": v.get("headers") or headers or [],
            "data": v["data"],
            "metadata": v.get("metadata"),
        }
    if hasattr(v, "columns") and hasattr(v, "values"):  # a pandas DataFrame
        return {
            "headers": [str(c) for c in v.columns],
            "data": v.values.tolist(),
            "metadata": None,
        }
    if hasattr(v, "tolist"):  # a numpy array
        v = v.tolist()
    rows = [list(r) if isinstance(r, (list, tuple)) else [r] for r in (v or [])]
    if headers is None:
        n = len(rows[0]) if rows else (ncols or 0)
        headers = [str(i + 1) for i in range(n)]
    elif rows:
        headers = list(headers)[
            : len(rows[0])
        ]  # Gradio shows no more headers than the data has columns
    return {"headers": list(headers), "data": rows, "metadata": None}


def _label_value(v):
    """A Label's value as /config holds it: {label, confidences}."""
    if isinstance(v, dict) and "label" in v:
        return v
    if isinstance(v, dict):
        pairs = sorted(
            ((str(k), float(c)) for k, c in v.items()), key=lambda kv: -kv[1]
        )
        return {
            "label": pairs[0][0] if pairs else None,
            "confidences": [{"label": k, "confidence": c} for k, c in pairs],
        }
    return {"label": None if v is None else str(v), "confidences": None}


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
    "TextArea": "value",
    "CheckboxGroup": "choices",
    "Label": "value",
    "Code": "value",
    "ColorPicker": "value",
    "DownloadButton": "label",
    "Dataframe": "value",
    "Image": "value",
    "Video": "value",
    "Gallery": "value",
    "Files": "value",
}


# the components that take more than one positional argument, in Gradio 5's order (the rest take one: _FIRST_ARG)
_POSITIONAL = {
    "Slider": ["minimum", "maximum", "value"],
    "Code": ["value", "language"],
    "DownloadButton": ["label", "value"],
    "Tab": ["label", "visible", "interactive"],
}


def _positional(name, args, kw, defaults):
    kw = {**defaults, **kw}
    # Gradio turns positional arguments into keywords and lets them win over a keyword of the same name
    # (blocks.updateable): gr.Button("A", value="B") is "A", which InterruptButton(value="Interrupt") relies on
    names = _POSITIONAL.get(name) or [_FIRST_ARG.get(name, "value")]
    for key, value in zip(names, args):
        kw[key] = value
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
# aliases and look-alikes Gradio 5 names by their own /config type
Text = Textbox  # gr.Text is gr.Textbox
TextArea = _component("TextArea", default_props={"lines": 7, "max_lines": 20})
TextArea._type = "textbox"
Files = _component("Files", default_props={"file_count": "multiple"})
Files._type = "file"
CheckboxGroup = _component("CheckboxGroup")
Label = _component("Label")
Code = _component("Code")
ColorPicker = _component("ColorPicker")
DownloadButton = _component("DownloadButton")
DownloadButton._config_defaults = {"variant": "secondary", "size": "lg"}
DownloadButton._type = "downloadbutton"
Dataframe = _component("Dataframe")
Image = _component("Image")
Video = _component("Video")
Gallery = _component("Gallery")
Timer = _component(
    "Timer"
)  # what `every=` adds: ticks every `value` seconds while `active`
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


class State(_Block):
    """gr.State: a value that lives with the page, not in a component. It is in /config (type `state`, in the layout where it was
    made, drawing nothing) and in an event's inputs and outputs, but the call API does not carry it: the harness keeps it here.
    One value for the whole process (the shim serves one local page), where Gradio keeps one per browser session."""

    _type = "state"

    def __init__(self, value=None, **kw):
        import copy  # noqa: PLC0415

        super().__init__()  # an id, and a place in the layout; the value is not a prop (it can be any Python object)
        b = _blocks()
        if b is not None:
            if callable(value) and not isinstance(
                value, (type, _Block)
            ):  # a function: its first value, and a load event, as for any component
                self.props = {"value": value}
                self._value_from_function(b)
                value = self.props.pop("value")
            b.state[self._id] = copy.deepcopy(value)

    def to_config(self) -> dict:
        return {"id": self._id, "type": "state", "props": {}}


class Dataset(_Block):
    _type = "dataset"


class SelectData:
    """The event data of a `.select`: what was picked. The shim's call API carries none, so a handler that asks gets Nones."""

    def __init__(self, target=None, data=None, index=None, value=None, selected=True):
        self.target, self.index, self.value, self.selected = (
            target,
            index,
            value,
            selected,
        )


EventData = SelectData  # gr.EventData: the same plain holder


_FILE_LIKE = {"audio", "file", "image", "video"}


def Examples(
    examples=None,
    inputs=None,
    outputs=None,
    fn=None,
    cache_examples=None,
    cache_mode=None,
    examples_per_page=10,
    label="Examples",
    elem_id=None,
    run_on_click=False,
    visible=True,
    example_labels=None,
    **_,
):
    """A table of samples; clicking one fills `inputs` (Gradio's `load_example`). `fn`, caching and `run_on_click` are not run."""
    b = _blocks()
    if b is None:
        raise RuntimeError("gr.Examples outside gr.Blocks()")
    comps = [inputs] if isinstance(inputs, _Block) else list(inputs or [])
    if isinstance(examples, (str, os.PathLike)):
        raise NotImplementedError(
            "gr.Examples from a folder is not supported by the shim"
        )

    def as_row(r):
        if len(comps) == 1:
            return list(r) if isinstance(r, (list, tuple)) and len(r) == 1 else [r]
        return list(r)

    rows = [as_row(r) for r in (examples or [])]

    def cell(c, v):
        return (
            os.path.basename(v) if c._type in _FILE_LIKE and isinstance(v, str) else v
        )

    ds = Dataset(
        label=None
        if label == "Examples"
        else label,  # Gradio's /config has no label for the default
        samples=[[cell(c, v) for c, v in zip(comps, r)] for r in rows],
        headers=[c.props.get("label") for c in comps],
        components=[c._type for c in comps],
        type="tuple",
        samples_per_page=examples_per_page,
        sample_labels=example_labels,
        visible=visible,
    )

    def load(index):
        row = rows[int(index)]
        return row[0] if len(comps) == 1 else list(row)

    b._add(load, ds, comps, "load_example", [(ds._id, "click")])
    b.dependencies[-1]["show_api"] = False
    return ds


class _Theme:
    """gr.themes.*: a theme is a look for Gradio's own page, which the shim does not have. Everything is accepted and ignored."""

    def __init__(self, *a, **kw):
        pass

    def set(self, **kw):
        return self

    def __getattr__(self, name):
        if name.startswith("__"):
            raise AttributeError(name)
        return _Theme()

    def __call__(self, *a, **kw):
        return _Theme()


class _Themes:
    Base = Default = Soft = Monochrome = Glass = Citrus = Ocean = Origin = _Theme
    sizes = colors = fonts = _Theme()

    def __getattr__(self, name):
        if name.startswith("__"):
            raise AttributeError(name)
        return _Theme


themes = _Themes()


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
        self.state: dict[int, Any] = {}  # gr.State values, by component id
        self._pending_loads: list = []  # (fn, component, targets) of a function given as value=, added when the Blocks closes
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
            pending, self._pending_loads = self._pending_loads, []
            for fn, comp, targets in pending:
                self._add(fn, None, [comp], None, targets)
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
            derived = (
                getattr(fn, "__name__", None) or type(fn).__name__
                if fn is not None
                else "fn"
            ).replace("<lambda>", "lambda")
            # Gradio drops what is not a word character, space or hyphen from a name it derives ("a.b!" is "ab")
            name = self._unique(
                api_name or re.sub(r"[^\w\s-]", "", derived)
            )  # a callable object (chatterbox's Pipeline) is named by its class, as Gradio does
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
            # preprocess=False: the function gets what the page sent; postprocess=False: what it returns goes out as it is
            "preprocess": kw.get("preprocess", True),
            "postprocess": kw.get("postprocess", True),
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
    return one value per output component (Gradio's call-API result shape).
    A gr.State is an input and an output like any other in the wiring and the call: the page sends a placeholder for it and gets
    null back (what Gradio's own call API does), while its value is kept in `blocks.state`."""
    dep = blocks.dependencies[dep_id]
    fn = blocks.fns.get(dep_id)
    comps = blocks.components
    is_state = lambda i: getattr(comps.get(i), "_type", None) == "state"  # noqa: E731
    if fn is None:
        return [None] * len(dep["outputs"])
    sent = list(data) + [None] * (len(dep["inputs"]) - len(data))
    raw = dep.get("preprocess") is False
    args = [
        blocks.state.get(i)
        if is_state(i)
        else _raw_input(comps.get(i), v)
        if raw
        else _from_wire(comps.get(i), v)
        for i, v in zip(dep["inputs"], sent)
    ]
    if blocks.dict_inputs.get(dep_id):
        result = fn({comps[i]: v for i, v in zip(dep["inputs"], args)})
    else:
        result = fn(*_with_event_data(fn, args))
    if inspect.isgenerator(result):
        # every yield is a partial answer the page shows as it comes (Gradio's `generating` event); the last one is the answer
        posted = [None] * len(dep["outputs"])
        for value in result:
            posted = _post(blocks, dep, value)
            _emit({"type": "generating", "data": posted})
        return posted
    return _post(blocks, dep, result)


def _raw_input(comp: "_Block | None", v: Any):
    """preprocess=False: the function gets the wire value itself. A file it names still has to be one the upload route stored."""
    if (
        getattr(comp, "_type", None) in {"audio", "image", "video", "file"}
        and v is not None
    ):
        for f in v if isinstance(v, list) else [v]:
            _checked_path(comp, f, "a file")
    return v


def _with_event_data(fn, args: list) -> list:
    """A parameter annotated gr.SelectData / gr.EventData is filled by Gradio, not by an input: give it an empty one.
    A function that has none of those is called as it always was."""
    try:
        params = list(inspect.signature(fn).parameters.values())
    except (TypeError, ValueError):
        return args

    def wants_event(prm) -> bool:
        ann = prm.annotation
        return (ann if isinstance(ann, str) else getattr(ann, "__name__", "")).split(
            "."
        )[-1] in ("SelectData", "EventData")

    if not any(wants_event(p) for p in params):
        return args
    out, it = [], iter(args)
    for prm in params:
        if wants_event(prm):
            out.append(SelectData())
        elif prm.kind is inspect.Parameter.VAR_POSITIONAL:
            out.extend(it)
        else:
            try:
                out.append(next(it))
            except StopIteration:
                break
    return out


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
    raw = dep.get("postprocess") is False
    wire = []
    for i, v in zip(outs, values):
        comp = blocks.components.get(i)
        if raw and getattr(comp, "_type", None) != "state":
            wire.append(_jsonable(v))
            continue
        if getattr(comp, "_type", None) == "state":
            if not (isinstance(v, dict) and v.get("__type__") == "update"):
                blocks.state[i] = v
            wire.append(None)  # the value stays here; the page gets a null in its place
            continue
        wire.append(_to_wire(comp, v))
    return wire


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


def _checked_path(comp: "_Block", v: Any, what: str) -> str:
    """The path a file-like input names: only one the upload route stored, or the component's own default."""
    if isinstance(v, str) and v == comp.props.get("value"):
        return v
    path = v.get("path") if isinstance(v, dict) else None
    if not isinstance(path, str) or not path:
        raise ValueError(f"{what} input must be the FileData an upload returned")
    if upload_check is None or not upload_check(path):
        raise ValueError("that file was not uploaded to this page")
    return path


def _image_input(comp: "_Block", v: Any):
    """An `image` input as the function takes it: the path for type="filepath", a PIL image for "pil", else a uint8 array."""
    path = _checked_path(comp, v, "an image")
    kind = comp.props.get("type", "numpy")
    if kind == "filepath":
        return path
    try:
        from PIL import Image as PILImage  # noqa: PLC0415
    except ImportError:
        raise ValueError("reading an image as pixels needs Pillow") from None
    img = PILImage.open(path)
    if kind == "pil":
        return img
    import numpy as np  # noqa: PLC0415

    return np.asarray(img.convert("RGB"))


def _dataframe_input(comp: "_Block", v: Any):
    """A `dataframe` input as the function takes it: a pandas DataFrame (Gradio's default), a numpy array or a list of rows."""
    rows = v.get("data") if isinstance(v, dict) else v
    headers = v.get("headers") if isinstance(v, dict) else None
    kind = comp.props.get("type", "pandas")
    if kind == "array":
        return rows
    if kind == "numpy":
        import numpy as np  # noqa: PLC0415

        return np.array(rows)
    try:
        import pandas as pd  # noqa: PLC0415
    except ImportError:
        raise ValueError('a dataframe with type="pandas" needs pandas') from None
    return pd.DataFrame(rows, columns=headers or None)


# The host's own type table differs between machines (on Windows it is the registry, where .zip is
# "application/x-zip-compressed"), and the type decides what the page shows inline, so these are fixed.
_MIME_TYPES = {
    ".bmp": "image/bmp",
    ".flac": "audio/flac",
    ".gif": "image/gif",
    ".jpeg": "image/jpeg",
    ".jpg": "image/jpeg",
    ".m4a": "audio/mp4",
    ".mp3": "audio/mpeg",
    ".mp4": "video/mp4",
    ".ogg": "audio/ogg",
    ".opus": "audio/ogg",
    ".png": "image/png",
    ".txt": "text/plain",
    ".wav": "audio/wav",
    ".webm": "video/webm",
    ".webp": "image/webp",
    ".zip": "application/zip",
}


def _mime_type(path: str) -> str | None:
    known = _MIME_TYPES.get(os.path.splitext(path)[1].lower())
    if known:
        return known
    import mimetypes  # noqa: PLC0415

    return mimetypes.guess_type(path)[0]


def _valid_file_type(path: str, types) -> bool:
    """Gradio's file_types: an extension (".npz") or a kind ("image", "audio", "video", "text", "file")."""
    mime = (_mime_type(path) or "").lower()
    for t in types if isinstance(types, (list, tuple)) else [types]:
        t = str(t).lower()
        if t == "file" or (t.startswith(".") and path.lower().endswith(t)):
            return True
        if t in ("image", "audio", "video", "text") and mime.startswith(t + "/"):
            return True
    return False


def _from_wire(comp: "_Block | None", v: Any):
    """A call's input as the function takes it. `file`, `audio`, `image`, `video` and `dataframe` change: FileData -> its path (a
    list of paths for file_count="multiple") or, for audio and image, its samples or pixels, and only for a path the upload
    route stored."""
    kind = getattr(comp, "_type", None)
    if v is None:
        return v
    if kind == "number":
        lo, hi = comp.props.get("minimum"), comp.props.get("maximum")
        if lo is not None and v < lo:
            raise ValueError(f"Value {v} is less than minimum value {lo}.")
        if hi is not None and v > hi:
            raise ValueError(f"Value {v} is greater than maximum value {hi}.")
        return _round_to_precision(v, comp.props.get("precision"))
    if kind in ("dropdown", "radio") and comp.props.get("type") == "index":
        values = [
            c[1] if isinstance(c, (list, tuple)) else c
            for c in comp.props.get("choices") or []
        ]
        pick = lambda x: values.index(x) if x in values else None  # noqa: E731
        return [pick(x) for x in v] if isinstance(v, list) else pick(v)
    if kind == "audio":
        return _audio_input(comp, v)
    if kind == "image":
        return _image_input(comp, v)
    if kind == "video":
        return _checked_path(
            comp, v.get("video", v) if isinstance(v, dict) else v, "a video"
        )
    if kind == "dataframe":
        return _dataframe_input(comp, v)
    if kind != "file":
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
        types = comp.props.get("file_types")
        if types and not _valid_file_type(path, types):
            raise ValueError(
                f"Invalid file type. Please upload a file that is one of these formats: {types}"
            )
        paths.append(path)
    if comp.props.get("file_count") == "multiple":
        return paths
    return paths[0] if paths else None


# what a handler's value becomes on the wire, by component type (the others go through _jsonable)
_FILE_KINDS = {"audio", "image", "video", "downloadbutton", "gallery", "file"}
_OUT_KINDS = _FILE_KINDS | {"dataframe", "label"}


def _round_to_precision(v, precision):
    """gr.Number's rounding: none for precision None, an int for 0, else that many decimals."""
    if precision is None or isinstance(v, bool) or not isinstance(v, (int, float)):
        return v
    return int(round(v, 0)) if precision == 0 else round(v, precision)


def _plain_out(comp: "_Block", kind: str, v: Any):
    """What Gradio's own postprocess makes of a value for the components that have no file in them."""
    if kind == "textbox":
        return None if v is None else str(v)
    if kind == "number":
        return _round_to_precision(v, comp.props.get("precision"))
    if kind == "slider":
        v = comp.props.get("minimum", 0) if v is None else v
        return _round_to_precision(v, comp.props.get("precision"))
    if kind == "checkbox":
        return bool(v)
    if kind == "checkboxgroup":
        return [] if v is None else v if isinstance(v, list) else [v]
    if kind == "button":
        return str(v)
    if kind == "label":
        return {} if v is None else _label_value(v)
    if kind == "dataframe":
        return _dataframe_value(
            [] if v is None else v, comp.props.get("headers"), _col_count(comp)
        )
    if kind == "json":
        if isinstance(v, str):
            import json  # noqa: PLC0415

            return json.loads(v)  # Gradio: the string has to be valid JSON
        return _jsonable(v)
    return _jsonable(v)


def _col_count(comp: "_Block") -> int:
    n = comp.props.get("col_count", 3)
    return int(n[0] if isinstance(n, (list, tuple)) else n)


_PLAIN_KINDS = {
    "textbox",
    "number",
    "slider",
    "checkbox",
    "checkboxgroup",
    "button",
    "label",
    "dataframe",
    "json",
}


def _to_wire(comp: "_Block | None", v: Any):
    kind = getattr(comp, "_type", None)
    if isinstance(v, _Block):
        v = v.as_update()
    if isinstance(v, dict) and v.get("__type__") == "update":
        # gr.Audio(value=path), a picked voice say: the page needs a file it can play and send back
        value = v.get("value")
        if kind in _OUT_KINDS and value is not None:
            if (
                isinstance(value, str)
                and kind in _FILE_LIKE | {"downloadbutton"}
                and not os.path.isfile(value)
            ):
                return v
            return {**v, "value": _convert_out(kind, value, comp)}
        return v
    if kind in _FILE_KINDS and v is not None:
        return _convert_out(kind, v, comp)
    if kind in _PLAIN_KINDS:
        return _plain_out(comp, kind, v)
    return _jsonable(v)


def _convert_out(kind: str, v: Any, comp: "_Block | None" = None):
    fmt = (comp.props.get("format") if comp is not None else None) or "webp"
    if kind == "audio":
        return _audio_file(v)
    if kind == "image":
        return _image_file(v, fmt)
    if kind == "video":  # Gradio 5's video value: {video: FileData, subtitles}
        return {"video": _file_out(v), "subtitles": None}
    if kind == "downloadbutton":
        return _file_out(v)
    if kind == "file":
        return (
            [_file_out(x) for x in v] if isinstance(v, (list, tuple)) else _file_out(v)
        )
    if kind == "gallery":
        return _gallery_items(v, fmt)
    return _plain_out(comp, kind, v) if comp is not None else _jsonable(v)


# set by the harness: where an output file goes, and how to name and type it: (bytes, name, mime) -> FileData-like dict
file_sink: Callable[[bytes, str, str], dict] | None = None


def _sink(data: bytes, name: str, mime: str) -> dict:
    if file_sink is not None:
        return file_sink(data, name, mime)
    if audio_sink is not None and mime.startswith("audio/"):
        return audio_sink(data, name)
    raise RuntimeError("shim: no file sink (the harness sets it)")


def _file_out(path) -> dict:
    """A file the function made, as a file the page can fetch."""
    path = os.fspath(path)
    with open(path, "rb") as f:
        data = f.read()
    return _sink(
        data,
        os.path.basename(path),
        _mime_type(path) or "application/octet-stream",
    )


def _image_file(v, fmt: str = "webp") -> dict:
    """A path, a PIL image or a pixel array -> an image the page can fetch: the file itself for a path, else encoded in `fmt`
    (Gradio's own default is webp)."""
    import io  # noqa: PLC0415

    if isinstance(v, (str, os.PathLike)):
        return _file_out(v)
    if not hasattr(v, "save"):
        import numpy as np  # noqa: PLC0415
        from PIL import Image as PILImage  # noqa: PLC0415

        arr = np.asarray(v)
        if arr.dtype.kind == "f":
            arr = np.clip(arr * (255 if arr.size and arr.max() <= 1 else 1), 0, 255)
        v = PILImage.fromarray(arr.astype("uint8"))
    buf = io.BytesIO()
    v.save(buf, format=fmt)
    ext = "jpeg" if fmt.lower() in ("jpg", "jpeg") else fmt.lower()
    return _sink(buf.getvalue(), f"image.{ext}", f"image/{ext}")


def _gallery_items(v, fmt: str = "webp") -> list:
    """Gradio 5's gallery value: [{image | video: FileData, caption}]."""
    out = []
    for x in (
        v
        if isinstance(v, (list, tuple))
        and not (
            len(v) == 2
            and isinstance(v[1], str)
            and not isinstance(v[0], str)
            and hasattr(v[0], "save")
        )
        else [v]
    ):
        caption = None
        if isinstance(x, (tuple, list)) and len(x) == 2:
            x, caption = x
        if isinstance(x, (str, os.PathLike)) and os.fspath(x).lower().endswith(
            (".mp4", ".webm", ".mov", ".mkv")
        ):
            out.append({"video": _file_out(x), "caption": caption})
        else:
            out.append({"image": _image_file(x, fmt), "caption": caption})
    return out


# set by serve.py: where generated audio goes, and how to name it
audio_sink: Callable[[bytes, str], dict] | None = None


def _audio_file(v) -> dict:
    """(sample_rate, ndarray) or a path -> a file the page can fetch."""
    import io
    import wave

    if isinstance(v, (tuple, list)) and len(v) == 2 and not isinstance(v[0], str):
        import numpy as np  # a path needs no numpy

        sr, arr = v
        arr = np.asarray(arr)
        if arr.dtype.kind == "f":
            # Gradio normalizes float audio by its peak (to avoid clipping); so do we
            peak = np.abs(arr).max() if arr.size else 0
            arr = (arr / peak * 32767).astype("<i2") if peak else arr.astype("<i2")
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
    return (
        _sink(data, name, "audio/wav")
        if file_sink is not None or audio_sink is None
        else audio_sink(data, name)
    )


def __getattr__(name: str):
    # Everything the shim does not have, by name: this error is the gap list.
    raise AttributeError(
        f"gradio shim has no {name!r} (add it to tts_webui/zero_gradio/shim/gradio)"
    )
