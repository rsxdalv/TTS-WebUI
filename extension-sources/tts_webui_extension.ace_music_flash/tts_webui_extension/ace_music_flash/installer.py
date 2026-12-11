"""Install the `acemusic` program, its Python environment and the models.

The program is the upstream release file for this computer, checked against the published
`.sha256` before one named member is read from the archive (the same rules as upstream's
install.sh: archive paths never become filesystem destinations). The Python environment
(torch, vLLM or MLX) is prepared by `acemusic setup` with uv, outside this extension's venv.
"""

from __future__ import annotations

import hashlib
import io
import os
import shutil
import stat
import subprocess
import tarfile
import urllib.request
import zipfile
from pathlib import Path
from typing import Callable, List, Optional

from .platform_plan import Plan, detect_plan
from .settings import Settings

Log = Callable[[str], None]


class InstallError(RuntimeError):
    pass


def _noop(_: str) -> None:
    pass


def _fetch(url: str, timeout: int = 120) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": "tts-webui-ace-music-flash"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as reply:
            return reply.read()
    except OSError as e:
        raise InstallError(f"could not download {url}: {e}") from e


def parse_sha256(text: str) -> str:
    """First field of the first line of a `sha256sum`-style file."""
    parts = text.strip().split()
    if not parts or len(parts[0]) != 64:
        raise InstallError("the checksum file is not a sha256 listing")
    return parts[0].lower()


def verify_sha256(data: bytes, expected: str) -> None:
    actual = hashlib.sha256(data).hexdigest()
    if actual != expected.lower():
        raise InstallError("archive checksum mismatch; nothing was installed")


def extract_program(archive: bytes, asset: str, member: str) -> bytes:
    """Read only the one named executable out of the archive."""
    try:
        if asset.endswith(".zip"):
            with zipfile.ZipFile(io.BytesIO(archive)) as z:
                return z.read(member)
        with tarfile.open(fileobj=io.BytesIO(archive), mode="r:*") as t:
            f = t.extractfile(member)
            if f is None:
                raise KeyError(member)
            return f.read()
    except (KeyError, tarfile.TarError, zipfile.BadZipFile) as e:
        raise InstallError(f"{asset} does not hold {member!r}") from e


def install_program(settings: Settings, plan: Optional[Plan] = None, log: Log = _noop) -> Path:
    plan = plan or detect_plan()
    if not plan.asset:
        raise InstallError(
            f"upstream ships no prebuilt program for {plan.system}-{plan.arch}; build it from source "
            "(cargo build --release --locked) and put it in "
            f"{settings.bin_dir()}, or set ACEMUSIC on PATH"
        )
    base = settings.release_base_url.rstrip("/")
    log(f"Downloading {plan.asset}")
    archive = _fetch(f"{base}/{plan.asset}", timeout=600)
    expected = parse_sha256(_fetch(f"{base}/{plan.asset}.sha256").decode("utf-8", "replace"))
    verify_sha256(archive, expected)

    member = "acemusic.exe" if plan.asset.endswith(".zip") else "acemusic"
    program = extract_program(archive, plan.asset, member)

    dest = settings.binary()
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest.with_name(dest.name + ".new")
    tmp.write_bytes(program)
    tmp.chmod(tmp.stat().st_mode | stat.S_IXUSR | stat.S_IXGRP | stat.S_IXOTH)
    if dest.exists():  # keep one rollback copy, like upstream's installer
        shutil.copy2(dest, dest.with_name(dest.name + ".previous"))
    tmp.replace(dest)
    version = subprocess.run([str(dest), "--version"], capture_output=True, text=True, timeout=60)
    if version.returncode != 0:
        raise InstallError(f"the installed program does not run: {version.stderr.strip() or version.stdout.strip()}")
    log(f"Installed {dest} ({version.stdout.strip()})")
    return dest


def program_env(settings: Settings, plan: Optional[Plan] = None) -> dict:
    env = dict(os.environ)
    if plan:
        env.update(plan.env)
    if settings.python:
        env["ACEMUSIC_PYTHON"] = settings.python
    env.setdefault("PYTHONUTF8", "1")
    return env


def precision_args(settings: Settings) -> List[str]:
    return [] if settings.precision == "auto" else ["--precision", settings.precision]


def _stream(argv: List[str], env: dict, log: Log) -> int:
    log("$ " + " ".join(argv))
    try:
        proc = subprocess.Popen(argv, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, bufsize=1)
    except OSError as e:
        raise InstallError(f"could not run {argv[0]}: {e}") from e
    assert proc.stdout is not None
    for line in proc.stdout:
        log(line.rstrip())
    return proc.wait()


def run_setup(settings: Settings, plan: Optional[Plan] = None, log: Log = _noop) -> None:
    """`acemusic setup`: the Python environment for this machine, prepared by uv."""
    plan = plan or detect_plan()
    if shutil.which("uv") is None and not settings.python:
        log("warning: `uv` is not on PATH; acemusic setup needs it (or set the 'python' setting)")
    argv = [str(settings.binary()), "setup", "--models", str(settings.models_path())]
    argv += precision_args(settings) + ["--source", settings.source]
    rc = _stream(argv, program_env(settings, plan), log)
    if rc != 0:
        raise InstallError(f"acemusic setup exited with {rc}; the manual route is `uv sync --extra {' --extra '.join(plan.extras) or 'pytorch'}` and the 'python' setting")


def download_models(settings: Settings, plan: Optional[Plan] = None, log: Log = _noop, dry_run: bool = False) -> None:
    """`acemusic download`: lm + dit + decoder (about 8 GB at int4). A stopped download continues."""
    argv = [str(settings.binary()), "download", "--models", str(settings.models_path()), "--source", settings.source]
    argv += precision_args(settings)
    if dry_run:
        argv.append("--dry-run")
    rc = _stream(argv, program_env(settings, plan), log)
    if rc != 0:
        raise InstallError(f"acemusic download exited with {rc}; run it again to continue")


def is_installed(settings: Settings) -> bool:
    return settings.binary().is_file()


def models_present(settings: Settings, precision: Optional[str] = None) -> bool:
    """A cheap look at the models folder (the authority is `acemusic download`, which verifies)."""
    root = settings.models_path()
    lm = "lm" if (precision or settings.precision) in ("bf16", "auto") else f"lm-{precision or settings.precision}"
    # upstream's layout: lm/ is bf16; the quantised LMs are lm-int4/, lm-int8/, ...
    needed = [root / lm / "config.json", root / "dit" / "config.json", root / "decoder" / "config.json"]
    return all(p.is_file() for p in needed)


def install_all(settings: Settings, log: Log = _noop, plan: Optional[Plan] = None) -> None:
    plan = plan or detect_plan()
    for note in plan.notes:
        log(note)
    install_program(settings, plan, log)
    run_setup(settings, plan, log)
    download_models(settings, plan, log)
