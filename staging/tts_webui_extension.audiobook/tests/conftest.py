import pytest


@pytest.fixture(autouse=True)
def no_app_environment(monkeypatch, tmp_path):
    """The tests must not pick up the settings of an app that runs them."""
    for name in ("OPENAI_PROXY_HOST", "OPENAI_API_KEY"):
        monkeypatch.delenv(name, raising=False)
    monkeypatch.chdir(tmp_path)
