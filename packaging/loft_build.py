"""Write src/shared/loft-build.ts, the only build-time file that differs between builds.

The committed source is the production (APP_ID com.yuzheng.agentloft.studio) tree. The trial build
gets its bundle ID and default profile from this file only: the main process reads BUNDLE_ID through
the LOFT_BUNDLE_ID define in electron.vite.config.ts.
"""
import json
from pathlib import Path

from bundle import PRODUCT_VERSION, bundle_id, profile_name

HERE = Path(__file__).resolve().parent
LOCK = json.loads((HERE / "upstream.json").read_text())
VERSION = LOCK["version"]


def write(core, *, trial=False):
    """Write src/shared/loft-build.ts."""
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
