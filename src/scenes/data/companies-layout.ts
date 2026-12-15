import { getBoardGlowGradients } from "@/cards/cover/cover-layout";
import type { BoardGlow, CoverBoard } from "@/cards/registry";

// Mintlify's green light, pooled along the top and bottom of the board.
const MINTLIFY_GLOWS: BoardGlow[] = [
  { at: { x: 0.5, y: 0 }, color: "#016642", size: { x: 1.3, y: 0.22 } },
  { at: { x: 0.5, y: 1 }, color: "#047343", size: { x: 1.4, y: 0.26 } },
];

// The CSS boards (no lamp) follow v9's cover art: near-black Mintlify lit
// green at its edges, matte black Wealthsimple, paper-blue RBC, a charcoal
// Mosaic grid. The lamp's own inputs (accent, base, glows, optics) stay.
const MINTLIFY_CSS_GLOWS: BoardGlow[] = [
  { at: { x: 0.2, y: 0 }, color: "#0b6a43", size: { x: 0.9, y: 0.16 } },
  { at: { x: 0.5, y: 1 }, color: "#0c7447", size: { x: 1.2, y: 0.14 } },
];

const MUTED_INK = "rgba(255, 255, 255, 0.62)";

const frostedOptics = (
  tint: string,
  tabY: number,
  density = 0.5,
  pipeGlow = 1
) => ({
  caustic: tint,
  density,
  maxFrostPx: 9,
  pipeGlow,
  tabY,
  tint,
});

export const BOARDS = {
  github: {
    accent: "#d6d6d6",
    background:
      "linear-gradient(180deg, #323234 0%, #262628 55%, #1d1d1f 100%)",
    base: "#292929",
    ink: MUTED_INK,
    logoFinish: "deboss",
    logoFit: { scale: 0.92, x: 8 },
    material: "frosted-poly",
    optics: frostedOptics("#303030", 42, 0.52),
  },
  mintlify: {
    accent: "#9be8d8",
    background: `${getBoardGlowGradients(MINTLIFY_CSS_GLOWS)}, linear-gradient(180deg, #05231a 0%, #03130e 50%, #04190f 100%)`,
    base: "#1f6156",
    glows: MINTLIFY_GLOWS,
    ink: "#3ddc97",
    logoFinish: "glass",
    logoFit: { x: 8 },
    material: "glass",
    optics: frostedOptics("#2a6460", 113, 0.5, 0.92),
    rim: "rgb(72 224 156 / 0.38)",
  },
  mosaic: {
    accent: "#d4efe3",
    background:
      "linear-gradient(180deg, #1c1c1c 0%, #242424 55%, #2e2e2e 100%)",
    base: "#43876d",
    ink: MUTED_INK,
    logoFinish: "print",
    logoFit: { x: -7 },
    material: "frosted-poly",
    optics: frostedOptics("#5eb693", 184),
    pattern: "grid",
  },
  rbc: {
    accent: "#b8d6ff",
    background:
      "linear-gradient(180deg, #3683dc 0%, #2e76cf 55%, #296bc2 100%)",
    base: "#324e88",
    ink: "#9fe0ff",
    logoFinish: "hot-foil",
    logoFit: { x: 8 },
    material: "frosted-poly",
    optics: frostedOptics("#4a68a6", 149, 0.5, 1.02),
    texture: "paper",
  },
  wealthsimple: {
    accent: "#e2dcd2",
    background:
      "radial-gradient(130% 60% at 0% 0%, rgb(255 255 255 / 0.1), transparent 70%), linear-gradient(180deg, #2b2a28 0%, #201f1d 55%, #191817 100%)",
    base: "#5c5344",
    ink: MUTED_INK,
    logoFinish: "foil",
    logoFit: { scale: 1.06, x: 6, y: -10 },
    material: "frosted-poly",
    optics: frostedOptics("#877b68", 78),
  },
} satisfies Record<string, CoverBoard>;

export const GAP_X = 285;
export const GAP_Y = 18;
export const START_X = 80;
export const START_Y = 200;
