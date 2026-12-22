"""Fixtures for both test folders (tests/ and the test_*.py files under tts_webui/)."""

import sys
import time

import pytest


@pytest.fixture(autouse=True)
def hold_config_refresh(monkeypatch):
    """get_config_value reads config.json again once a few seconds have passed since the import, which replaces what a
    test put in `config`: how long the run has taken must not decide that. A test of the refresh sets _last_refresh."""
    module = sys.modules.get("tts_webui.config.config_utils")
    if module:
        monkeypatch.setattr(module, "_last_refresh", time.monotonic())
