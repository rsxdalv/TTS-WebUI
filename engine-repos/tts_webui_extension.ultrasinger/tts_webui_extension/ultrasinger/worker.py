"""Runs UltraSinger's command line in a process of its own: ``python -m tts_webui_extension.ultrasinger.worker <args>``.

A process per song, because upstream keeps its settings in a module global, ends with sys.exit, replaces torch.load
while it loads models, and holds models in memory until the process ends.
"""

import os
import sys
from importlib import metadata

COMPAT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "_compat")


def upstream_dir():
    """The folder of UltraSinger.py. The upstream wheel installs its sources as a top-level folder named ``src``."""
    return os.path.dirname(
        str(metadata.distribution("UltraSinger").locate_file("src/UltraSinger.py"))
    )


def prepare_path():
    # Appended: a real python-Levenshtein or Unidecode, if the user installed one, is found first.
    sys.path.append(COMPAT)
    sys.path.insert(0, upstream_dir())


def main():
    prepare_path()
    import UltraSinger

    UltraSinger.main(sys.argv[1:])


if __name__ == "__main__":
    main()
