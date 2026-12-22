"""
Integration tests for tts_webui CLI.
"""

from pathlib import Path

import pytest
from typer.testing import CliRunner

from tts_webui.cli import app

runner = CliRunner()


class TestCLI:
    """Tests for CLI commands."""

    @pytest.mark.integration
    def test_cli_app_exists(self):
        """Test that the CLI app is properly initialized."""
        assert app is not None
        assert hasattr(app, "command")

    @pytest.mark.integration
    def test_troubleshoot_command(self, change_to_temp_dir):
        """Test troubleshoot command."""
        # Create minimal requirements.txt
        (Path.cwd() / "requirements.txt").write_text("pytest\ngradio")

        result = runner.invoke(app, ["troubleshoot"])

        assert "Python executable:" in result.stdout
        assert "Python version:" in result.stdout

    @pytest.mark.integration
    def test_troubleshoot_missing_files(self, change_to_temp_dir):
        """Test troubleshoot with missing files."""
        result = runner.invoke(app, ["troubleshoot"])

        # Should show warnings but not crash
        assert result.exit_code in [0, 1]
        assert "Python executable:" in result.stdout

    @pytest.mark.integration
    def test_serve_command_missing_launcher(self, change_to_temp_dir):
        """Test serve command when the Go launcher is missing."""
        result = runner.invoke(app, ["serve"])

        # Should exit with error
        assert result.exit_code == 2
        assert "launcher not found" in result.stdout
