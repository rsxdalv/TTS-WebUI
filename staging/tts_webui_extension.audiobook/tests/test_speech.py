import json

import pytest
from fixtures import FakeSpeechApi
from tts_webui_extension.audiobook.speech import (
    SpeechClient,
    SpeechError,
    app_api_key,
    app_url,
    normalise_url,
)


def test_the_request_is_an_openai_speech_request():
    with FakeSpeechApi() as api:
        client = SpeechClient(api.url + "/v1/")
        audio = client.speech("fake", "Hello", "a", 1.25, {"seed": 1})
        assert client.models() == ["fake"]
        assert client.voices("fake") == [("Ann", "a")]

    assert audio.startswith(b"RIFF")
    assert api.requests == [
        {
            "model": "fake",
            "input": "Hello",
            "response_format": "wav",
            "speed": 1.25,
            "voice": "a",
            "params": {"seed": 1},
        }
    ]


@pytest.mark.parametrize(
    "status,retryable", [(400, False), (404, False), (502, True), (503, True)]
)
def test_errors(status, retryable):
    with FakeSpeechApi() as api:
        api.answers.append((status, b'{"error": {"message": "why it failed"}}'))
        with pytest.raises(SpeechError, match="why it failed") as caught:
            SpeechClient(api.url).speech("fake", "x")

    assert caught.value.retryable is retryable


def test_nothing_listening_is_retryable():
    with pytest.raises(SpeechError, match="OpenAI TTS API") as caught:
        SpeechClient("http://127.0.0.1:1", timeout=5).speech("m", "x")

    assert caught.value.retryable


def test_redirects_are_not_followed():
    with FakeSpeechApi() as api:
        with pytest.raises(SpeechError, match="302"):
            SpeechClient(api.url, "secret")._request("/redirect")


def test_the_app_key_goes_only_to_the_app(tmp_path, monkeypatch):
    (tmp_path / "config.json").write_text(
        json.dumps({"extension_openai_tts_api": {"port": 7001, "api_key": "k1"}})
    )

    assert app_url(tmp_path) == "http://127.0.0.1:7001"
    assert app_api_key("http://localhost:7001", tmp_path) == "k1"
    assert app_api_key("http://example.com:7001", tmp_path) == ""
    assert app_api_key("http://127.0.0.1:9", tmp_path) == ""

    monkeypatch.setenv("OPENAI_PROXY_HOST", "http://127.0.0.1:7002")
    monkeypatch.setenv("OPENAI_API_KEY", "k2")
    assert app_url(tmp_path) == "http://127.0.0.1:7002"
    assert app_api_key("http://127.0.0.1:7002/v1", tmp_path) == "k2"
    assert app_api_key("http://127.0.0.1:7001", tmp_path) == ""


def test_addresses():
    assert normalise_url("localhost:7778/v1") == "http://localhost:7778"
    with pytest.raises(SpeechError):
        normalise_url("file:///etc/passwd")
    with pytest.raises(SpeechError):
        normalise_url("http://127.0.0.1:port")
