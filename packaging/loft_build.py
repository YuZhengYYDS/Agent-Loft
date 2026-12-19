"""Write the build-time files that differ between the production and the trial build.

The committed source is the production (brand.py APP_ID com.yuzheng.agentloft.studio) tree.
The trial build only changes the bundle ID in two branded files and the generated
src/shared/loft-build.ts, exactly as the old studio/brand.py + build.py prepare() did.
"""
import json
from pathlib import Path

from bundle import PRODUCT_VERSION, bundle_id, profile_name

HERE = Path(__file__).resolve().parent
LOCK = json.loads((HERE / "upstream.json").read_text())
VERSION = LOCK["version"]

# brand.py replaced com.stablyai.orca with its APP_ID in these files only. Values are the
# number of quoted bundle IDs (including .helper/.dev/.local variants) in each file.
TRIAL_FILES = {
    "src/main/notifications/macos-notification-bundle-id.ts": 1,
    "src/main/macos-permissions/macos-tcc-prompt-watch.ts": 6,
}


def apply_trial_bundle_id(core):
    before, after = "'" + bundle_id(False), "'" + bundle_id(True)
    for name, count in TRIAL_FILES.items():
        path = Path(core) / name
        text = path.read_text(encoding="utf-8")
        if text.count(before) != count or after in text:
            raise ValueError(f"Unexpected bundle IDs in {path}; review the trial override")
        path.write_text(text.replace(before, after), encoding="utf-8")


def write(core, *, trial=False):
    """Write src/shared/loft-build.ts. A trial stage also needs apply_trial_bundle_id() once."""
    # Compatibility checks and binary downloads must track the pinned engine, not the product.
    (Path(core) / "src/shared/loft-build.ts").write_text(
        f"export const UPSTREAM_VERSION = {json.dumps(VERSION)}\n"
        f"export const PRODUCT_VERSION = {json.dumps(PRODUCT_VERSION)}\n"
        f"export const BUNDLE_ID = {json.dumps(bundle_id(trial))}\n"
        f"export const DEFAULT_PROFILE = {json.dumps(profile_name(trial))}\n"
    )


if __name__ == "__main__":
    # For editing and type-checking in place: writes src/shared/loft-build.ts (production) into
    # the given tree, the repository root by default. Builds call write() on their own stage.
    import sys
    write(Path(sys.argv[1]) if len(sys.argv) > 1 else HERE.parent)
