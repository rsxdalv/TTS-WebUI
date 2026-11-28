import os
import subprocess
import sys

from tts_webui.utils.get_path_from_root import get_path_from_root


def _open_in_file_manager(folder_path: str):
    if sys.platform == "darwin":
        subprocess.check_call(["open", "--", folder_path])
    elif sys.platform.startswith("linux"):
        subprocess.check_call(["xdg-open", folder_path])
    elif sys.platform == "win32":
        subprocess.Popen(["explorer", folder_path])
    else:
        raise NotImplementedError(f"open_folder is not supported on {sys.platform}")


def open_folder(folder_path: str):
    """Open a folder chosen by the program (model folders and the like).

    The path must be an existing directory. Anything else is refused, so a
    file is never handed to the desktop opener.
    """
    if not isinstance(folder_path, str) or not folder_path:
        raise ValueError("folder path must be a non-empty string")
    real = os.path.realpath(folder_path)
    if not os.path.isdir(real):
        raise ValueError(f"not a folder: {folder_path!r}")
    _open_in_file_manager(real)


if __name__ == "__main__":
    open_folder(get_path_from_root("data", "models"))
