from tts_webui_extension.ace_music_flash import generation
from tts_webui_extension.ace_music_flash.service import PORTS
from tts_webui_extension.ace_music_flash.settings import Settings, save_settings


def test_generate_end_to_end_against_the_fake(fake_ace, home, monkeypatch):
    save_settings(Settings())
    real = generation.ServiceManager
    monkeypatch.setattr(generation, "ServiceManager", lambda s: real(s, ports=[fake_ace.port]))
    marks = []
    path, meta = generation.generate("Warm jazz", "", 30, seed=7, progress=lambda f, m: marks.append(f))
    assert path.endswith(".flac") and open(path, "rb").read() == b"fLaC-fake"
    assert meta["seed"] == 7 and meta["bpm"] == 118 and meta["model"] == "ACE-Music-V1-Flash"
    assert marks[0] == 0.0 and 1.0 in marks
    assert "webui" in path


def test_random_seed_when_negative(fake_ace, home, monkeypatch):
    save_settings(Settings())
    real = generation.ServiceManager
    monkeypatch.setattr(generation, "ServiceManager", lambda s: real(s, ports=[fake_ace.port]))
    generation.generate("x", "", 0, seed="", use_random_seed=False)
    body = [b for m, p, b in fake_ace.requests if p == "/api/sessions"][0]
    assert body["seed"] >= 0 and "duration" not in body
