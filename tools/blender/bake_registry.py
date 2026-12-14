"""
Every picture the Blender bakes write, and what it holds.

One entry per asset (repository path): the bake that writes it, its
encoding, what each channel holds, its frame (space, scale, lights) and the
constants the app repeats (`shared`, each {"value", "file", "name"}).
`bake_common.write_manifests(bake)` writes `<asset>.bake.json` for a bake's
assets once it has written them; `python3 tools/blender/bake_manifests.py`
writes them for the committed pictures without rendering. tools/check-bakes.ts
compares each manifest with its picture and with the app's constants.

Keep an entry in step with its bake's docstring, which explains it in full.
"""

LOGO_TILES = {
    "r": "grey strip of four square tiles (r = g = b): "
    "0 normal x * 0.5 + 0.5 (x right), 1 normal y * 0.5 + 0.5 (y down), "
    "2 ambient occlusion, 3 height * 0.25 + 0.5 (px)",
}
SUNS_30 = [{"elevationDeg": 30, "azimuthDeg": a} for a in (0, 60, 120, 180, 240, 300)]
SUNS_10 = [{"elevationDeg": 10, "azimuthDeg": a} for a in (0, 60, 120, 180, 240, 300)]
ID1_SHARED = {
    "wall": {"value": 11, "file": "src/lib/id1.ts", "name": "ID1_WALL"},
    "thickness": {"value": 14, "file": "src/lib/id1.ts", "name": "ID1_THICKNESS"},
}
ID1_BAKE = "tools/blender/id1-bake.py"
PLANE_BAKE = "tools/blender/paper-plane-bake.py"
LOGO_BAKE = "tools/blender/folder-logo-bake.py"
TOP_DOWN = {"space": "local px, straight-down orthographic camera", "axes": "x right, y down"}


def _logo(name, process):
    return (
        f"src/assets/logos/{name}-relief.webp",
        {
            "bake": LOGO_BAKE,
            "encoding": "webp-lossless",
            "channels": LOGO_TILES,
            "frame": {**TOP_DOWN, "box": "the folder's 84 x 84 logo box", "process": process},
        },
    )


def _plane(model):
    return [
        (
            f"src/assets/paper-plane/{model}-maps.webp",
            {
                "bake": PLANE_BAKE,
                "encoding": "webp-lossy q94",
                "channels": {
                    "r": "camber and crease slope x (0.5 flat)",
                    "g": "camber and crease slope y (0.5 flat)",
                    "b": "paper stack optical density",
                    "a": "ambient occlusion, dilated across seams",
                },
                "frame": {"space": "the sheet's UV, front over back", "sheetPx": [306, 396]},
            },
        ),
        (
            f"src/assets/paper-plane/{model}-prt.webp",
            {
                "bake": PLANE_BAKE,
                "encoding": "webp-lossy q90",
                "channels": {"r": "irradiance: sqrt(E / 1.35), 4 x 4 tiles (rows 0-1 front, 2-3 back)"},
                "frame": {"space": "the sheet's UV", "lights": {"ring": "suns at 30 degrees"}},
            },
        ),
    ]


IPAD_FRAME = {"space": "world px, straight down; ipad-pro.json gives the sprite and screen rects"}
IPAD_SOURCE = {"model": "ipad-pro-pre-2025/*.usdz (12.9-inch, 6th generation)", "from": "$BAKE_SOURCES"}

ASSETS = dict(
    [
        _logo("github", "deboss"),
        _logo("wealthsimple", "foil"),
        _logo("mintlify", "glass"),
        _logo("rbc", "hot-foil"),
        _logo("mosaic", "print"),
        *_plane("arrowhead"),
        *_plane("basic-dart"),
        (
            "src/assets/paper/paper-curl.webp",
            {
                "bake": "tools/blender/paper-curl-bake.py",
                "encoding": "webp-lossless",
                "channels": {
                    "r": "height / max, high byte",
                    "g": "height / max, low byte",
                    "b": "desk ambient occlusion (contact shadow)",
                },
                "frame": {**TOP_DOWN, "tiles": ["sheet 240 x 300", "sticky 200 x 200"]},
                "shared": {
                    "margin": {"value": 0.18, "file": "src/components/lighting/paper-shader.wgsl", "name": "CURL_MAP_MARGIN"},
                },
            },
        ),
        (
            "src/assets/swag/bag-wrinkles.png",
            {
                "bake": "tools/blender/swag-bag-wrinkles.py",
                "encoding": "png grey",
                "channels": {"r": "fold height px: (v - 128) / 40"},
                "frame": {"space": "bag local px, texels on grid points", "pxPerTexel": 1.5, "bag": [180, 240]},
                "shared": {
                    "cell": {"value": 1.5, "file": "src/cards/swag-cover/swag-bag-controller-config.ts", "name": "FOLD_CELL"},
                    "levels": {"value": 40, "file": "src/cards/swag-cover/swag-bag-controller-config.ts", "name": "FOLD_LEVELS"},
                },
            },
        ),
        (
            "src/assets/swag/bag-process.webp",
            {
                "bake": "tools/blender/swag-bag-process-bake.py",
                "encoding": "webp-lossless",
                "channels": {"r": "sealing marks height px: (v - 128) / 110 (g, b repeat r)"},
                "frame": {"space": "bag local px, texels on grid points", "pxPerTexel": 0.5, "bag": [180, 240]},
                "shared": {
                    "cell": {"value": 0.5, "file": "src/cards/swag-cover/swag-bag-controller-config.ts", "name": "PROCESS_CELL"},
                    "levels": {"value": 110, "file": "src/cards/swag-cover/swag-bag-controller-config.ts", "name": "PROCESS_LEVELS"},
                    "sideSeal": {"value": 8, "file": "src/lib/swag-bag-constants.ts", "name": "BAG_SIDE_SEAL"},
                    "bottomSeal": {"value": 10, "file": "src/lib/swag-bag-constants.ts", "name": "BAG_BOTTOM_SEAL"},
                    "topSeal": {"value": 7, "file": "src/lib/swag-bag-constants.ts", "name": "BAG_TOP_SEAL"},
                    "zipY": {"value": 19, "file": "src/lib/swag-bag-constants.ts", "name": "BAG_ZIP_Y"},
                },
            },
        ),
        (
            "src/assets/desk/oak-room.webp",
            {
                "bake": "tools/blender/oak-studio.py",
                "encoding": "webp-lossless",
                "channels": {
                    "r": "day diffuse", "g": "night diffuse", "b": "day satin reflection",
                },
                "frame": {"space": "1.6 m square orthographic probe, peak-normalized linear light"},
            },
        ),
        (
            "src/assets/desk/oak-fibres.webp",
            {
                "bake": "tools/blender/oak_fibres.py",
                "encoding": "webp-lossless",
                "channels": {
                    "r": "grain heading (v - 128) / 512",
                    "g": "estimated fibre dive (v - 128) / 1280",
                    "b": "orientation coherence",
                },
                "frame": {"space": "one sample per 8 x 8 white-oak texels"},
            },
        ),
        (
            "src/assets/desk/white-oak.webp",
            {
                "bake": "tools/blender/desk-oak-bake.py",
                "encoding": "webp-lossless",
                "channels": {
                    "rg": "finished slopes x/y: (v - 128) / 1600",
                    "b": "matched diffuse grain",
                    "a": "satin finish roughness, 159..255",
                },
                "frame": {"space": "four horizontal 3072 x 384 oak strips, 1000 x 125 mm each"},
                "shared": {
                    "slopeScale": {"value": 1600, "file": "src/components/lighting/desk-shadow-shader.wgsl", "name": "OAK_SLOPE_SCALE"},
                },
            },
        ),
        (
            "src/assets/desk/desk-laminate.webp",
            {
                "bake": "tools/blender/desk-laminate-bake.py",
                "encoding": "webp-lossless",
                "channels": {
                    "r": "slope x: (v - 128) / 127 * 0.08",
                    "g": "slope y (down the screen): (v - 128) / 127 * 0.08",
                    "b": "roughness: v / 255",
                },
                "frame": {"space": "desk tile, repeats", "pxPerTexel": 1},
                "shared": {
                    "maxSlope": {"value": 0.08, "file": "src/components/lighting/desk-shadow-shader.wgsl", "name": "LAMINATE_MAX_SLOPE"},
                    "maxSlopeTs": {"value": 0.08, "file": "src/components/lighting/desk-laminate-map.ts", "name": "LAMINATE_MAX_SLOPE"},
                    "tile": {"value": 512, "file": "src/components/lighting/desk-shadow-shader.wgsl", "name": "LAMINATE_TILE"},
                },
            },
        ),
        (
            "src/assets/id1/id1-maps.webp",
            {
                "bake": ID1_BAKE,
                "encoding": "webp-lossless",
                "channels": {
                    "r": "normal x * 0.5 + 0.5 (x right)",
                    "g": "normal y * 0.5 + 0.5 (y down)",
                    "b": "sRGB albedo, naming the finish",
                    "a": "coverage",
                },
                "frame": {**TOP_DOWN, "pxPerTexel": 1 / 3, "layers": "chassis above movers", "unitPx": [382, 88]},
                "shared": ID1_SHARED,
            },
        ),
        (
            "src/assets/id1/id1-prt.webp",
            {
                "bake": ID1_BAKE,
                "encoding": "webp-lossy q90",
                "channels": {"r": "irradiance: sqrt(E / 1.35), 4 x 8 tiles, rows 0-3 chassis, 4-7 movers"},
                "frame": {
                    **TOP_DOWN,
                    "lights": {"tiles0to5": SUNS_30, "tile6": "overhead sun", "tile7": "even sky", "tiles8to13": SUNS_10},
                    "azimuth": "atan2(y, x), y down the screen",
                },
                "shared": ID1_SHARED,
            },
        ),
        *[
            (
                f"src/assets/id1/{name}.webp",
                {
                    "bake": ID1_BAKE,
                    "encoding": "webp-lossy q88",
                    "channels": {"rgba": "AgX studio beauty render, straight alpha"},
                    "frame": {**TOP_DOWN, "pxPerTexel": 1 / 3},
                    "shared": ID1_SHARED,
                },
            )
            for name in ("id1-chassis", "id1-keys")
        ],
        (
            "src/assets/moss-world/ipad-pro.webp",
            {
                "bake": "tools/blender/ipad-pro-bake.py",
                "encoding": "webp-lossy",
                "channels": {"rgba": "Cycles studio render, straight alpha"},
                "frame": IPAD_FRAME,
                "source": IPAD_SOURCE,
            },
        ),
        (
            "src/assets/moss-world/ipad-pro-albedo.webp",
            {
                "bake": "tools/blender/ipad-pro-bake.py",
                "encoding": "webp-lossless",
                "channels": {"rgb": "base colour, sRGB", "a": "ambient occlusion (4mm)"},
                "frame": IPAD_FRAME,
                "source": IPAD_SOURCE,
            },
        ),
        (
            "src/assets/moss-world/ipad-pro-surface.webp",
            {
                "bake": "tools/blender/ipad-pro-bake.py",
                "encoding": "webp-lossless",
                "channels": {
                    "rg": "shading normal xy, x right and y down, * 0.5 + 0.5",
                    "b": "roughness",
                    "a": "metallic",
                },
                "frame": IPAD_FRAME,
                "source": IPAD_SOURCE,
            },
        ),
    ]
)


def for_bake(bake):
    """The assets a bake writes, by its repository path."""
    return {asset: entry for asset, entry in ASSETS.items() if entry["bake"] == bake}
