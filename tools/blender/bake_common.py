"""
Shared plumbing for the Blender bakes in tools/blender/.

Every bake writes its pictures through `encode_webp` and then a manifest
beside them (`<asset>.bake.json`, `write_manifest`): what the picture holds,
how it is encoded, its frame on the desk and the constants the runtime must
share with it. `tools/check-bakes.ts` (run by `pnpm test`) reads every
manifest and fails when a picture no longer matches it or a runtime constant
drifted from the bake's.

Source models live outside the repository. `source_path` finds them in
`$BAKE_SOURCES` (default `~/Downloads`) and says where it looked when one is
missing, instead of a bare path error deep inside Blender.

Import from a bake with:

  sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
  import bake_common
"""

import hashlib
import json
import os
import shutil
import struct
import subprocess
import sys
import zlib

ARGS = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
CWEBP = shutil.which("cwebp") or "/opt/homebrew/bin/cwebp"
MANIFEST_VERSION = 1


def opt(flag, default):
    """`--flag value` from the arguments after Blender's `--`."""
    if flag in ARGS:
        index = ARGS.index(flag)
        if index + 1 < len(ARGS):
            return ARGS[index + 1]
    return default


def has_flag(flag):
    return flag in ARGS


def repo_path(*parts):
    return os.path.join(REPO, *parts)


def source_root():
    """Where source models live: `$BAKE_SOURCES`, default ~/Downloads."""
    return os.path.expanduser(os.environ.get("BAKE_SOURCES", "~/Downloads"))


def source_path(name):
    """A source model from `source_root()`, or a clear exit if it is missing."""
    root = source_root()
    path = os.path.join(root, name)
    if not os.path.exists(path):
        raise SystemExit(
            f"Missing bake source {name!r}: looked in {root}. "
            "Put it there or point BAKE_SOURCES at its folder."
        )
    return path


def write_png(rgba_u8, path):
    """An 8-bit RGBA PNG from an (h, w, 4) uint8 array, no imaging library."""
    h, w, _ = rgba_u8.shape
    rows = b"".join(b"\x00" + rgba_u8[y].tobytes() for y in range(h))

    def chunk(tag, data):
        return (
            struct.pack(">I", len(data))
            + tag
            + data
            + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)
        )

    header = struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0)
    with open(path, "wb") as f:
        f.write(
            b"\x89PNG\r\n\x1a\n"
            + chunk(b"IHDR", header)
            + chunk(b"IDAT", zlib.compress(rows, 6))
            + chunk(b"IEND", b"")
        )


def encode_webp(rgba_u8, out, lossless=True, quality=90):
    """Writes `out` as WebP: lossless and exact (alpha kept under zero alpha)
    for data, or lossy at `quality` for pictures."""
    tmp = out + ".tmp.png"
    write_png(rgba_u8, tmp)
    args = [CWEBP, "-quiet"]
    args += ["-lossless", "-exact", "-z", "9"] if lossless else ["-q", str(quality), "-m", "6", "-sharp_yuv"]
    subprocess.run(args + [tmp, "-o", out], check=True)
    os.remove(tmp)


def sha256(path):
    digest = hashlib.sha256()
    with open(path, "rb") as f:
        for block in iter(lambda: f.read(1 << 16), b""):
            digest.update(block)
    return digest.hexdigest()


def image_size(path):
    """(width, height) from a PNG or WebP header."""
    with open(path, "rb") as f:
        head = f.read(32)
    if head[:8] == b"\x89PNG\r\n\x1a\n":
        return struct.unpack(">II", head[16:24])
    if head[:4] != b"RIFF" or head[8:12] != b"WEBP":
        raise ValueError(f"{path}: neither PNG nor WebP")
    kind = head[12:16]
    if kind == b"VP8X":
        return (1 + int.from_bytes(head[24:27], "little"), 1 + int.from_bytes(head[27:30], "little"))
    if kind == b"VP8L":
        bits = int.from_bytes(head[21:25], "little")
        return (1 + (bits & 0x3FFF), 1 + ((bits >> 14) & 0x3FFF))
    if kind == b"VP8 ":
        width, height = struct.unpack("<HH", head[26:30])
        return (width & 0x3FFF, height & 0x3FFF)
    raise ValueError(f"{path}: unknown WebP chunk {kind!r}")


def write_manifest(asset, entry, extra_frame=None):
    """Writes `<asset>.bake.json` beside a baked picture (`asset` relative to
    the repository), from its `bake_registry` entry."""
    path = repo_path(asset)
    width, height = image_size(path)
    manifest = {
        "version": MANIFEST_VERSION,
        "bake": entry["bake"],
        "asset": os.path.basename(asset),
        "sha256": sha256(path),
        "width": width,
        "height": height,
        "encoding": entry["encoding"],
        "channels": entry["channels"],
        "frame": {**entry["frame"], **(extra_frame or {})},
        "shared": entry.get("shared", {}),
        "source": entry.get("source"),
    }
    out = path + ".bake.json"
    with open(out, "w") as f:
        json.dump(manifest, f, indent=2, sort_keys=True)
        f.write("\n")
    print(f"wrote {asset}.bake.json")
    return out


def write_manifests(bake_file, extra_frame=None):
    """Manifests for every asset a bake writes (call it once they are written)."""
    import bake_registry

    bake = os.path.relpath(os.path.abspath(bake_file), REPO)
    entries = bake_registry.for_bake(bake)
    if not entries:
        raise SystemExit(f"{bake} has no assets in bake_registry.py")
    for asset, entry in entries.items():
        if os.path.exists(repo_path(asset)):
            write_manifest(asset, entry, extra_frame)
