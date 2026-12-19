"""Exclude the upstream phone client from the disposable macOS bundle."""
from contextlib import ExitStack
import os
from pathlib import Path


_DIRECTORY = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW


def _remove_tree(parent: int, name: str) -> None:
    # macOS ships Python 3.9, before shutil.rmtree supported dir_fd.
    directory = os.open(name, _DIRECTORY, dir_fd=parent)
    try:
        with os.scandir(directory) as entries:
            for entry in entries:
                if entry.is_symlink():
                    raise ValueError(f"Unexpected link in mobile-web: {entry.name}")
                if entry.is_dir(follow_symlinks=False):
                    _remove_tree(directory, entry.name)
                else:
                    os.unlink(entry.name, dir_fd=directory)
    finally:
        os.close(directory)
    os.rmdir(name, dir_fd=parent)


def prepare_mobile_web(resources: Path, core: Path) -> None:
    """Remove only the copy made by bundle.py. No mobile build or core is required."""
    resources = Path(resources).absolute()
    layout = Path("Agent Loft.app/Contents/Resources")
    if resources.parts[-3:] != layout.parts:
        raise ValueError(f"Not an Agent Loft staging directory: {resources}")
    stage = resources.parents[2]
    if not stage.name.startswith("loft-mac-"):
        raise ValueError(f"Refusing to change a non-staged application: {stage}")

    # Pin each directory before descending so even a substituted link cannot
    # redirect removal into the original app, the source tree or another bundle.
    with ExitStack() as stack:
        parent = os.open(stage, _DIRECTORY)
        stack.callback(os.close, parent)
        for component in (*layout.parts, "app.asar.unpacked", "out"):
            parent = os.open(component, _DIRECTORY, dir_fd=parent)
            stack.callback(os.close, parent)
        if "mobile-web" in os.listdir(parent):
            _remove_tree(parent, "mobile-web")
