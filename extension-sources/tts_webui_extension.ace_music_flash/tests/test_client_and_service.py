import os

import pytest

from tts_webui_extension.ace_music_flash.client import AceClient, AceError, progress_fraction
from tts_webui_extension.ace_music_flash.platform_plan import make_plan
from tts_webui_extension.ace_music_flash.service import ServiceManager, find_service
from tts_webui_extension.ace_music_flash.settings import Settings


def test_generate_follows_the_song_and_downloads_flac(fake_ace, tmp_path):
    seen = []
    c = AceClient(fake_ace.base)
    r = c.generate("Warm jazz", "[Verse]\nla", duration=30, seed=7, out_dir=tmp_path, poll=0.01, on_event=seen.append)
    assert r.path.read_bytes() == b"fLaC-fake" and r.path.suffix == ".flac"
    assert r.seed == 7 and r.metadata["bpm"] == 118 and r.status == "complete"
    body = [b for m, p, b in fake_ace.requests if p == "/api/sessions"][0]
    assert body == {"caption": "Warm jazz", "lyrics": "[Verse]\nla", "duration": 30.0, "seed": 7, "streaming": False}
    assert progress_fraction(seen[-2], 30) == 1.0


def test_unset_controls_stay_out_of_the_request(fake_ace, tmp_path):
    AceClient(fake_ace.base).generate("x", "", 0, -1, out_dir=tmp_path, poll=0.01, abc=False, bpm=None, keyscale="")
    body = [b for m, p, b in fake_ace.requests if p == "/api/sessions"][0]
    assert body == {"caption": "x", "streaming": False}


def test_abc_and_bpm_are_sent_when_set(fake_ace, tmp_path):
    AceClient(fake_ace.base).generate("x", out_dir=tmp_path, poll=0.01, abc=True, bpm=120, keyscale="A major")
    body = [b for m, p, b in fake_ace.requests if p == "/api/sessions"][0]
    assert body["abc"] is True and body["bpm"] == 120 and body["keyscale"] == "A major"


def test_error_event_raises(fake_ace, tmp_path):
    fake_ace.fail = True
    with pytest.raises(AceError, match="boom"):
        AceClient(fake_ace.base).generate("x", out_dir=tmp_path, poll=0.01)


def test_503_while_models_load_is_reported(fake_ace):
    fake_ace.readiness = "warming"
    with pytest.raises(AceError, match="503.*loading"):
        AceClient(fake_ace.base).create_session("x")


def test_empty_caption_refused(fake_ace):
    with pytest.raises(AceError, match="caption"):
        AceClient(fake_ace.base).create_session("  ")


def test_cancel_stops_the_song(fake_ace, tmp_path):
    fake_ace.polls = -1000  # never finishes by itself
    calls = {"n": 0}

    def cancelled():
        calls["n"] += 1
        if calls["n"] == 2:
            fake_ace.polls = 100
        return calls["n"] == 2

    AceClient(fake_ace.base).generate("x", out_dir=tmp_path, poll=0.01, cancelled=cancelled)
    assert any(p.endswith("/stop") for m, p, b in fake_ace.requests)


def test_find_service_and_status(fake_ace):
    assert find_service([fake_ace.port]) == fake_ace.base
    assert find_service([1]) is None
    m = ServiceManager(Settings(), make_plan("linux", "x86_64", None), ports=[fake_ace.port])
    assert m.status() == "ready"
    fake_ace.readiness = "warming"
    assert m.status() == "warming"


def test_ensure_running_reuses_a_running_service(fake_ace):
    m = ServiceManager(Settings(), make_plan("linux", "x86_64", None), ports=[fake_ace.port])
    assert m.ensure_running() == fake_ace.base


def test_ensure_running_respects_auto_start_off():
    m = ServiceManager(Settings(auto_start=False), make_plan("linux", "x86_64", None), ports=[1])
    from tts_webui_extension.ace_music_flash.service import ServiceError
    with pytest.raises(ServiceError, match="auto-start is off"):
        m.ensure_running()


def test_start_needs_the_program(home):
    from tts_webui_extension.ace_music_flash.service import ServiceError
    m = ServiceManager(Settings(), make_plan("linux", "x86_64", None), ports=[1])
    with pytest.raises(ServiceError, match="not installed"):
        m.start()


@pytest.mark.skipif(os.name == "nt", reason="fake program is a shell script")
def test_start_runs_service_start_with_the_planned_flags(home, fake_ace):
    s = Settings(precision="int4", staged="on")
    s.bin_dir().mkdir(parents=True)
    log = home / "argv.txt"
    s.binary().write_text(f'#!/bin/sh\necho "$@" > {log}\n')
    s.binary().chmod(0o755)
    m = ServiceManager(s, make_plan("linux", "x86_64", None), ports=[fake_ace.port])
    assert m.start() == fake_ace.base  # the fake is already "the service"; start returns at once
    # a second manager on a dead port makes start() really run the program
    m2 = ServiceManager(s, make_plan("linux", "x86_64", None), ports=[1])
    s.startup_timeout = 2
    from tts_webui_extension.ace_music_flash.service import ServiceError
    with pytest.raises(ServiceError):
        m2.start()
    argv = log.read_text()
    assert argv.startswith("service start --json --quiet") and "--staged" in argv and "--lm-backend transformers" in argv


def test_stop_posts_shutdown(fake_ace):
    m = ServiceManager(Settings(), make_plan("linux", "x86_64", None), ports=[fake_ace.port])
    assert m.stop(wait=5) is True
    assert fake_ace.shutdown_called
