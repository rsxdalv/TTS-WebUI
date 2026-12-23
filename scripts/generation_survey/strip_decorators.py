"""Remove the system A decorator lines from an engine tree (the "B-plain" variant).

    python strip_decorators.py <dir> [extra_decorator_name ...]

Only the decorator lines go. The wrapper function they sat on stays, so whatever
passed `tts_decorated` to dictionarize now passes a plain function.
"""

import ast
import pathlib
import re
import sys

SYSTEM_A = re.compile(
    r"^(decorator_extension_(outer|inner)(_generator)?"
    r"|decorator_apply_torch_seed(_generator)?"
    r"|decorator_save_metadata(_generator)?"
    r"|decorator_save_wav(_generator)?(_accumulated)?"
    r"|decorator_add_model_type(_generator)?"
    r"|decorator_add_base_filename(_generator)?(_accumulated)?"
    r"|decorator_add_date(_generator)?"
    r"|decorator_log_generation(_generator)?"
    r"|decorator_save_musicgen_npz"
    r"|log_function_time|log_generator_time)$"
)
# private engine decorators that only work inside the stack
PRIVATE_PERSISTENCE = re.compile(r"^_?(decorator_\w*save_metadata\w*|decorator_rvc_use_model_name_as_text)$")


def decorator_name(node):
    if isinstance(node, ast.Call):
        node = node.func
    if isinstance(node, ast.Attribute):
        return node.attr
    if isinstance(node, ast.Name):
        return node.id
    return ""


def strip_source(source, extra=()):
    drop = set()
    for node in ast.walk(ast.parse(source)):
        for dec in getattr(node, "decorator_list", []):
            name = decorator_name(dec)
            if SYSTEM_A.match(name) or PRIVATE_PERSISTENCE.match(name) or name in extra:
                drop.update(range(dec.lineno, dec.end_lineno + 1))
    lines = source.splitlines(keepends=True)
    return "".join(line for i, line in enumerate(lines, 1) if i not in drop), len(drop)


def strip_tree(root, extra=()):
    changed = {}
    for path in pathlib.Path(root).rglob("*.py"):
        source = path.read_text(encoding="utf-8")
        try:
            out, n = strip_source(source, extra)
        except SyntaxError:
            continue
        if n:
            path.write_text(out, encoding="utf-8")
            changed[str(path.relative_to(root))] = n
    return changed


if __name__ == "__main__":
    print(strip_tree(sys.argv[1], sys.argv[2:]))
