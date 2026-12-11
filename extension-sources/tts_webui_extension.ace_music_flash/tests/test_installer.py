import os
import stat

import pytest

from tts_webui_extension.ace_music_flash import installer
from tts_webui_extension.ace_music_flash.platform_plan import make_plan
from tts_webui_extension.ace_music_flash.settings import Settings

from conftest import make_tar, make_zip

POSIX = pytest.mark.skipif(os.name == "nt", reason="fake program is a shell script")


@POSIX
def test_install_program_verifies_and_extracts_only_the_named_member(home, release):
    plan = make_plan("linux", "x86_64", None)
    # a hostile extra member must never reach the disk
    srv = release(plan.asset, make_tar(extra=[("../evil", b"x")]))
    s = Settings(release_base_url=srv.base)
    logs = []
    dest = installer.install_program(s, plan, logs.append)
    assert dest == s.binary() and dest.is_file()
    assert dest.stat().st_mode & stat.S_IXUSR
    assert not (home / "evil").exists() and not (home.parent / "evil").exists()
    assert any("acemusic 0.1.0" in line for line in logs)


@POSIX
def test_checksum_mismatch_installs_nothing(home, release):
    plan = make_plan("linux", "x86_64", None)
    srv = release(plan.asset, make_tar(), checksum="0" * 64)
    s = Settings(release_base_url=srv.base)
    with pytest.raises(installer.InstallError, match="checksum mismatch"):
        installer.install_program(s, plan)
    assert not s.binary().exists()


def test_archive_without_the_program_is_refused(home, release):
    plan = make_plan("linux", "x86_64", None)
    srv = release(plan.asset, make_tar(member="something-else"))
    with pytest.raises(installer.InstallError, match="does not hold"):
        installer.install_program(Settings(release_base_url=srv.base), plan)


def test_zip_member_read():
    assert installer.extract_program(make_zip(), "a.zip", "acemusic.exe").startswith(b"#!/bin/sh")


def test_unsupported_machine_explains(home):
    with pytest.raises(installer.InstallError, match="no prebuilt program"):
        installer.install_program(Settings(), make_plan("linux", "arm64", None))


def test_missing_release_is_a_clear_error(home, release):
    plan = make_plan("linux", "x86_64", None)
    srv = release("other.tar.gz", b"x")
    with pytest.raises(installer.InstallError, match="could not download"):
        installer.install_program(Settings(release_base_url=srv.base), plan)


def test_bad_checksum_file():
    with pytest.raises(installer.InstallError):
        installer.parse_sha256("nonsense")


@POSIX
def test_setup_and_download_pass_the_chosen_options(home):
    s = Settings(precision="int8", source="modelscope", python="/opt/py/bin/python")
    s.bin_dir().mkdir(parents=True)
    s.binary().write_text('#!/bin/sh\necho "args: $@"\necho "py=$ACEMUSIC_PYTHON"\n')
    s.binary().chmod(0o755)
    logs = []
    installer.run_setup(s, make_plan("linux", "x86_64", None), logs.append)
    installer.download_models(s, make_plan("linux", "x86_64", None), logs.append, dry_run=True)
    text = "\n".join(logs)
    assert "setup --models" in text and "--precision int8" in text and "--source modelscope" in text
    assert "--dry-run" in text and "py=/opt/py/bin/python" in text


@POSIX
def test_failed_subprocess_is_an_install_error(home):
    s = Settings()
    s.bin_dir().mkdir(parents=True)
    s.binary().write_text("#!/bin/sh\nexit 3\n")
    s.binary().chmod(0o755)
    with pytest.raises(installer.InstallError, match="exited with 3"):
        installer.download_models(s, make_plan("linux", "x86_64", None))


def test_models_present_layout(home):
    s = Settings(precision="int4")
    assert not installer.models_present(s)
    for d in ("lm-int4", "dit", "decoder"):
        (s.models_path() / d).mkdir(parents=True)
        (s.models_path() / d / "config.json").write_text("{}")
    assert installer.models_present(s)
