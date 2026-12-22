import platform
import subprocess
import sys
from pathlib import Path
from typing import List, Optional

import typer

app = typer.Typer(help="tts-webui command line")


def _os_name() -> str:
    return "macos" if sys.platform == "darwin" else "linux"


def _arch_name() -> str:
    return "arm64" if platform.machine().lower() in ("arm64", "aarch64") else "amd64"


def _run_process(cmd: List[str]) -> int:
    try:
        return subprocess.call(cmd)
    except FileNotFoundError:
        typer.secho(f"Executable not found: {cmd[0]}", fg=typer.colors.RED)
        return 2


@app.command()
def serve(
    extra_args: Optional[List[str]] = typer.Argument(None),
) -> int:  # pragma: no cover - manual run
    """Start the web UI through the Go launcher (tts-webui[.exe] in the project root).

    The launcher runs this Python environment as is (--system-python) and starts
    the app right away (--start); extra arguments go to the launcher.
    """
    project_root = Path.cwd()
    launcher = next(
        (
            p
            for p in (
                project_root / "tts-webui.exe",
                project_root / "tts-webui",
                project_root / f"tts-webui-{_os_name()}-{_arch_name()}",
                project_root / "core" / "tts-webui",
            )
            if p.is_file()
        ),
        None,
    )
    if launcher is None:
        typer.secho(
            "Error: the Go launcher not found in the project root. The release zip "
            "contains it; or build it: cd core && go build -o ../tts-webui "
            "./cmd/tts-webui",
            fg=typer.colors.RED,
        )
        raise typer.Exit(code=2)

    cmd = [
        str(launcher),
        "launch",
        "--root",
        str(project_root),
        "--system-python",
        "--start",
    ] + (extra_args or [])
    typer.secho("Starting the launcher with: " + " ".join(cmd))
    raise typer.Exit(code=_run_process(cmd))


@app.command()
def troubleshoot() -> None:
    """Run basic troubleshooting checks and print recommendations."""
    project_root = Path.cwd()
    typer.secho("Running troubleshooting checks...")

    typer.echo(f"Python executable: {sys.executable}")
    typer.echo(f"Python version: {sys.version.splitlines()[0]}")

    errors = 0
    req = project_root / "requirements.txt"
    if req.exists():
        try:
            lines = [
                line.strip()
                for line in req.read_text(encoding="utf-8").splitlines()
                if line.strip() and not line.startswith("#")
            ]
            typer.echo(f"Found requirements.txt with {len(lines)} entries.")
        except Exception:
            typer.echo("Unable to read requirements.txt")
            errors += 1
    else:
        typer.echo("Warning: requirements.txt not found in project root.")
        errors += 1

    try:
        import importlib

        torch_spec = importlib.util.find_spec("torch")
        if torch_spec is None:
            typer.echo(
                "PyTorch not installed. If you expect GPU acceleration, install torch."
            )
            errors += 1
        else:
            import torch  # type: ignore

            typer.echo(f"PyTorch version: {torch.__version__}")
            try:
                typer.echo(f"CUDA available: {torch.cuda.is_available()}")
            except Exception:
                typer.echo("Unable to query CUDA availability on this platform.")
    except Exception as e:
        typer.echo("Troubleshoot check error:", e)

    if errors:
        typer.echo(f"Troubleshooting finished with {errors} warnings/errors.")
        raise typer.Exit(code=1)

    typer.echo("Basic troubleshooting checks passed.")


def main() -> None:  # pragma: no cover - manual run
    app()


if __name__ == "__main__":
    raise SystemExit(main())
