"""
Writes the bake manifests for the committed pictures, without rendering:

  python3 tools/blender/bake_manifests.py [--only src/assets/id1/id1-maps.webp]

Each bake writes its own manifests when it runs; use this after changing an
entry in bake_registry.py, or for a picture baked before manifests existed.
"""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bake_common  # noqa: E402
import bake_registry  # noqa: E402

only = sys.argv[sys.argv.index("--only") + 1] if "--only" in sys.argv else None
missing = []
for asset, entry in bake_registry.ASSETS.items():
    if only and asset != only:
        continue
    if not os.path.exists(bake_common.repo_path(asset)):
        missing.append(asset)
        continue
    bake_common.write_manifest(asset, entry)
if missing:
    raise SystemExit("missing baked pictures: " + ", ".join(missing))
