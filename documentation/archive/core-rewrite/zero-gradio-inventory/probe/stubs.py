"""Catch-all stub for modules that are not installed: lets an extension's UI-building code import without its model stack."""
import sys, types, importlib.abc, importlib.machinery

class Stub(types.ModuleType):
    __path__ = []
    def __getattr__(self, name):
        if name.startswith("__") and name.endswith("__"):
            raise AttributeError(name)
        v = _make(f"{self.__name__}.{name}")
        setattr(self, name, v); return v
    def __call__(self, *a, **k): return _make("call")
    def __mro_entries__(self, bases): return (object,)
    def __iter__(self): return iter(())
    def __bool__(self): return False
    def __getitem__(self, k): return self
    def __or__(self, o): return self
    def __enter__(self): return self
    def __exit__(self, *a): return False

def _make(name):
    return Stub(name)

class Finder(importlib.abc.MetaPathFinder, importlib.abc.Loader):
    def find_spec(self, name, path, target=None):
        return importlib.machinery.ModuleSpec(name, self, is_package=True)
    def create_module(self, spec): return Stub(spec.name)
    def exec_module(self, module): pass

def install():
    sys.meta_path.append(Finder())  # last: only what nothing else provides
