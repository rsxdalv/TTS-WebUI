"""Where the inference Python comes from: this venv, the 'python' setting, or `acemusic setup`."""

import importlib.util
import os
import sys

import pytest

from tts_webui_extension.ace_music_flash import installer
from tts_webui_extension.ace_music_flash.platform_plan import Gpu, make_plan
from tts_webui_extension.ace_music_flash.service import ServiceError, ServiceManager
from tts_webui_extension.ace_music_flash.settings import Settings

POSIX = pytest.mark.skipif(os.name == "nt", reason="fake program is a shell script")

NVIDIA = Gpu("nvidia", "RTX 4090", 24 * 1024**3)
AMD = Gpu("amd", "RX 9060 XT", 16 * 1024**3)


@pytest.fixture
def acemusic_in_venv(monkeypatch):
    """Make `import acemusic` look possible in this interpreter, without installing anything."""
    real = importlib.util.find_spec

    def find_spec(name, *a, **k):
        return object() if name == "acemusic" else real(name, *a, **k)

    monkeypatch.setattr(installer.importlib.util, "find_spec", find_spec)


@pytest.fixture
def no_acemusic_in_venv(monkeypatch):
    real = importlib.util.find_spec
    monkeypatch.setattr(installer.importlib.util, "find_spec", lambda name, *a, **k: None if name == "acemusic" else real(name, *a, **k))


@pytest.fixture(autouse=True)
def clean_env(monkeypatch):
    monkeypatch.delenv("ACEMUSIC_PYTHON", raising=False)


def test_find_spec_without_importing(no_acemusic_in_venv):
    assert installer.venv_has_acemusic() is False
    assert "acemusic" not in sys.modules  # looking must not import it (torch, vLLM...)


def test_the_real_check_does_not_import_acemusic():
    installer.venv_has_acemusic()
    assert "acemusic" not in sys.modules


def test_venv_mode_for_nvidia_and_apple(acemusic_in_venv):
    s = Settings()
    assert installer.python_mode(s, make_plan("linux", "x86_64", NVIDIA)) == "venv"
    assert installer.python_mode(s, make_plan("windows", "x86_64", NVIDIA)) == "venv"
    assert installer.python_mode(s, make_plan("darwin", "arm64", None)) == "venv"
    assert installer.effective_python(s, make_plan("linux", "x86_64", NVIDIA)) == sys.executable


def test_amd_and_unsupported_use_the_setup_fallback_even_with_acemusic_in_the_venv(acemusic_in_venv):
    s = Settings()
    assert installer.python_mode(s, make_plan("linux", "x86_64", AMD)) == "setup"
    assert installer.python_mode(s, make_plan("windows", "x86_64", AMD)) == "setup"
    plan = make_plan("freebsd", "x86_64", None)
    plan.runtime = "unsupported"
    assert installer.python_mode(s, plan) == "setup"
    assert installer.effective_python(s, make_plan("linux", "x86_64", AMD)) == ""


def test_no_gpu_runs_the_transformers_baseline_on_the_venv_torch(acemusic_in_venv):
    plan = make_plan("linux", "x86_64", None)
    assert plan.runtime == "transformers"
    assert installer.python_mode(Settings(), plan) == "venv"


def test_without_acemusic_in_the_venv_it_is_the_setup_fallback(no_acemusic_in_venv):
    s = Settings()
    assert installer.python_mode(s, make_plan("linux", "x86_64", NVIDIA)) == "setup"
    assert installer.effective_python(s, make_plan("linux", "x86_64", NVIDIA)) == ""


def test_the_python_setting_wins_over_the_venv(acemusic_in_venv):
    s = Settings(python="/opt/dev/bin/python")
    plan = make_plan("linux", "x86_64", NVIDIA)
    assert installer.python_mode(s, plan) == "setting"
    assert installer.effective_python(s, plan) == "/opt/dev/bin/python"


def test_program_env_sets_acemusic_python_only_when_there_is_one(acemusic_in_venv, monkeypatch):
    plan = make_plan("linux", "x86_64", NVIDIA)
    assert installer.program_env(Settings(), plan)["ACEMUSIC_PYTHON"] == sys.executable
    amd = make_plan("linux", "x86_64", AMD)
    assert "ACEMUSIC_PYTHON" not in installer.program_env(Settings(), amd)
    # a developer's exported variable is left alone in the fallback
    monkeypatch.setenv("ACEMUSIC_PYTHON", "/dev/py")
    assert installer.program_env(Settings(), amd)["ACEMUSIC_PYTHON"] == "/dev/py"


def test_describe_and_annotate_name_the_mode_once(acemusic_in_venv):
    plan = make_plan("linux", "x86_64", NVIDIA)
    s = Settings()
    assert "own venv" in installer.describe_environment(s, plan)
    installer.annotate(plan, s)
    installer.annotate(plan, s)
    assert sum("Python environment" in n for n in plan.notes) == 1
    assert "`acemusic setup` is skipped" in installer.describe_environment(s, plan)
    assert "fallback" in installer.describe_environment(s, make_plan("linux", "x86_64", AMD))
    assert "'python' setting" in installer.describe_environment(Settings(python="/p"), plan)


def _recording_program(s, out):
    s.bin_dir().mkdir(parents=True)
    s.binary().write_text(f'#!/bin/sh\necho "args: $@ py=$ACEMUSIC_PYTHON" >> {out}\n')
    s.binary().chmod(0o755)


@POSIX
def test_setup_is_skipped_in_venv_mode(home, acemusic_in_venv):
    s = Settings()
    out = home / "calls.txt"
    _recording_program(s, out)
    logs = []
    installer.run_setup(s, make_plan("linux", "x86_64", NVIDIA), logs.append)
    assert not out.exists()  # the program was not run at all
    assert any("own venv" in line for line in logs)


@POSIX
def test_setup_runs_in_the_fallback(home, no_acemusic_in_venv):
    s = Settings()
    out = home / "calls.txt"
    _recording_program(s, out)
    installer.run_setup(s, make_plan("linux", "x86_64", NVIDIA), lambda _: None)
    assert out.read_text().startswith("args: setup --models")
    assert out.read_text().rstrip().endswith("py=")  # no ACEMUSIC_PYTHON


@POSIX
def test_model_download_gets_the_venv_python_too(home, acemusic_in_venv):
    s = Settings()
    out = home / "calls.txt"
    _recording_program(s, out)
    installer.download_models(s, make_plan("linux", "x86_64", NVIDIA), lambda _: None, dry_run=True)
    assert f"py={sys.executable}" in out.read_text() and "download --models" in out.read_text()


@POSIX
def test_service_start_passes_this_interpreter_as_acemusic_python(home, acemusic_in_venv):
    s = Settings(startup_timeout=2)
    out = home / "calls.txt"
    _recording_program(s, out)
    m = ServiceManager(s, make_plan("linux", "x86_64", NVIDIA), ports=[1])
    with pytest.raises(ServiceError):  # nothing answers on port 1, so start() gives up after running the program
        m.start()
    line = out.read_text()
    assert line.startswith("args: service start --json --quiet") and f"py={sys.executable}" in line
    assert any("own venv" in n for n in m.plan.notes)


@POSIX
def test_service_start_in_the_fallback_leaves_acemusic_python_alone(home, no_acemusic_in_venv):
    s = Settings(startup_timeout=2)
    out = home / "calls.txt"
    _recording_program(s, out)
    m = ServiceManager(s, make_plan("linux", "x86_64", NVIDIA), ports=[1])
    with pytest.raises(ServiceError):
        m.start()
    assert out.read_text().rstrip().endswith("py=")
    assert any("acemusic setup" in n for n in m.plan.notes)
