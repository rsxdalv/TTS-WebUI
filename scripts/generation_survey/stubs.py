"""Stand-ins for model libraries that are not installed.

The finder sits at the END of sys.meta_path, so it only answers for modules that
nothing else can find, and only for names the engine's own source imports: a
library probing for an optional dependency still gets its ImportError. tts_webui
and the engine under test are never stubbed: a missing module there is a real
breakage and must show up as one.
"""

import ast
import importlib.abc
import importlib.machinery
import inspect
import pathlib
import sys
import types

STUBBED = set()


def _is_decorator_use(args, kwargs):
    return len(args) == 1 and not kwargs and (inspect.isfunction(args[0]) or inspect.isclass(args[0]))


class _StubMeta(type):
    def __getattr__(cls, name):
        if name.startswith("__") and name.endswith("__"):
            raise AttributeError(name)
        child = make_stub(f"{cls.__qualname__}.{name}")
        setattr(cls, name, child)
        return child

    def __call__(cls, *args, **kwargs):
        # only the generated stubs act as decorators, not engine subclasses of them
        if cls.__dict__.get("_is_stub") and _is_decorator_use(args, kwargs):
            return args[0]
        return super().__call__(*args, **kwargs)

    def __getitem__(cls, item):
        return cls

    def __or__(cls, other):
        return cls

    __ror__ = __or__

    def __iter__(cls):
        return iter(())

    def __len__(cls):
        return 0

    def __bool__(cls):
        return True


class Stub(metaclass=_StubMeta):
    def __init__(self, *args, **kwargs):
        pass

    def __getattr__(self, name):
        if name.startswith("__") and name.endswith("__"):
            raise AttributeError(name)
        value = make_stub(name)()
        object.__setattr__(self, name, value)
        return value

    def __call__(self, *args, **kwargs):
        if _is_decorator_use(args, kwargs):
            return args[0]
        return Stub()

    def __iter__(self):
        return iter(())

    def __len__(self):
        return 0

    def __bool__(self):
        return True

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False

    def __getitem__(self, item):
        return Stub()

    def __setitem__(self, key, value):
        pass

    def __contains__(self, item):
        return False


def make_stub(name):
    return _StubMeta(name, (Stub,), {"_is_stub": True})


class StubModule(types.ModuleType):
    def __getattr__(self, name):
        if name.startswith("__") and name.endswith("__"):
            raise AttributeError(name)
        value = make_stub(name)
        setattr(self, name, value)
        return value


def imported_by(root):
    """Top-level names of every absolute import anywhere in the engine's source."""
    names = set()
    for path in pathlib.Path(root).rglob("*.py"):
        try:
            tree = ast.parse(path.read_text(encoding="utf-8", errors="replace"))
        except SyntaxError:
            continue
        for node in ast.walk(tree):
            if isinstance(node, ast.Import):
                names.update(a.name.split(".")[0] for a in node.names)
            elif isinstance(node, ast.ImportFrom) and node.module and not node.level:
                names.add(node.module.split(".")[0])
    return names


class StubFinder(importlib.abc.MetaPathFinder, importlib.abc.Loader):
    def __init__(self, own_package, wanted, extra=()):
        self.own = own_package
        self.wanted = set(wanted) | {e.split(".")[0] for e in extra}

    def _wanted(self, fullname):
        parts = fullname.split(".")
        if parts[0] == "tts_webui":
            return False
        if parts[0] == "tts_webui_extension":
            own = self.own.split(".")
            # sibling extensions may be stubbed, the engine under test may not
            return len(parts) > 1 and parts[1] != own[1]
        if len(parts) == 1:
            return fullname in self.wanted
        return isinstance(sys.modules.get(".".join(parts[:-1])), StubModule)

    def find_spec(self, fullname, path=None, target=None):
        if not self._wanted(fullname):
            return None
        return importlib.machinery.ModuleSpec(fullname, self, is_package=True)

    def create_module(self, spec):
        module = StubModule(spec.name)
        module.__path__ = []
        module.__all__ = []
        module.__version__ = "99.0.0"
        STUBBED.add(spec.name)
        return module

    def exec_module(self, module):
        pass


def install(own_package, engine_root, extra=()):
    """extra: further names to stub, installed or not (they need hardware or data, or are imported dynamically)."""
    finder = StubFinder(own_package, imported_by(engine_root), extra)
    sys.meta_path.append(finder)
    for name in extra:
        module = finder.create_module(importlib.machinery.ModuleSpec(name, finder, is_package=True))
        sys.modules[name] = module
        if "." in name:
            parent, child = name.rsplit(".", 1)
            if parent in sys.modules:
                setattr(sys.modules[parent], child, module)
    return finder
