import { MathUtils } from "three";
import { tech } from "@/content/tech";
import { LOGOS } from "./logos";

// The tech constellation's shared state (docs/PLAN.md "Tech exploration"). GSAP owns `reveal` (the sail reveal's last
// third); the render loop owns the float and writes each icon's screen position for the DOM buttons; the DOM writes
// `hover`. No React state changes per frame.
export const constellation = {
  /** 0 hidden … 1 every icon in place (sequences/sailReveal.ts). */
  reveal: 0,
  /** 0 … 1 as the ship sails away (GSAP: setSail, travel): the network drifts aft, shrinks and fades behind it. */
  depart: 0,
  /** Index of the hovered or focused icon, or -1. */
  hover: -1,
  /** MY STACK (the centre node) hovered or focused. */
  coreHover: false,
  /** Per icon, this frame: screen position (px), on-screen size (px), opacity and how far its link has drawn (0 … 1); read by ui/TechConstellation. */
  screen: [] as { x: number; y: number; size: number; opacity: number; link: number }[],
  /** The MY STACK node this frame, like `screen`. */
  core: { x: 0, y: 0, size: 0, opacity: 0, link: 1 },
};

/**
 * On-screen icon size (px) for an icon `distance` metres away: one base size for the screen, nudged ±10 % by depth
 * so nearer icons read slightly larger without any one dominating.
 */
export function iconPixels(distance: number, viewportWidth: number, viewportHeight: number) {
  const base = MathUtils.clamp(Math.min(viewportWidth, viewportHeight) * 0.09, 50, 80);
  return base * (13 / distance) ** 0.35;
}

/** The selection id of the MY STACK node (its overview is `stackOverview` in content/tech.ts). */
export const STACK_ID = "stack";

/** Constellation techs (content order = priority) that have a logo. */
export const CONSTELLATION = tech.filter((t) => t.display === "constellation" && LOGOS[t.id]);

export const isTall = (aspect: number) => aspect < 0.8;

/**
 * The network, framed from the mast camera (sequences/cameras.ts MAST_CAMERA): every point is [x, y] in normalised
 * screen coordinates (-1…1, y up) and the distance from the camera in metres, so the composition holds on any screen
 * and the depths differ (near nodes larger, far ones smaller, all drifting with parallax). Seven nodes in an
 * asymmetric arc, kept in the negative space round the mast and sail and well in from the screen edges (owner,
 * 2026-10-25). Each links to MY STACK, or (below the sail's top edge) to its nearest neighbour, so every link is short
 * and none crosses the canvas; a parent is always an earlier node. Nodes follow content order.
 */
export const LAYOUTS = {
  wide: {
    // Above the main topsail, between the masts; the arc runs over the sail and down both sides, clear of the
    // foremast (x ≈ -0.43) and mainmast (x ≈ 0.17), with the lower third open for the description and controls.
    core: [-0.04, 0.6, 14],
    nodes: [
      [-0.56, 0.66, 13, -1], // React, above the fore topsail yard's end
      [-0.24, 0.84, 16, -1], // Next.js, between the foremast head and the sail
      [0.36, 0.82, 12, -1], // TypeScript
      [0.52, 0.42, 15, -1], // Node.js
      [-0.6, 0.12, 11.5, 0], // Python, linked up to React (a line to MY STACK would cut the sail's corner)
      [0.56, 0.0, 12.5, 3], // Java, inside the fore stay, linked up to Node.js
      [-0.5, -0.22, 12, 4], // MongoDB, over the sea beside the foremast, linked up to Python
    ],
  },
  tall: {
    // Phones (owner, 2026-10-25): low on the screen, within thumb reach, over the sail's foot and the sea, but above
    // the bottom controls, which sit above Safari's floating toolbar (safe area); the description opens at the top.
    core: [0.0, -0.22, 14],
    nodes: [
      [-0.5, -0.04, 12, -1], // React
      [-0.54, -0.36, 14, -1], // Next.js
      [0.5, -0.04, 12, -1], // TypeScript
      [0.54, -0.36, 14, -1], // Node.js
      [-0.24, -0.52, 13, -1], // Python
      [0.26, -0.52, 13, -1], // Java
      [0.0, 0.14, 12, -1], // MongoDB, above MY STACK
    ],
  },
} as const satisfies Record<
  string,
  { core: readonly [number, number, number]; nodes: readonly (readonly [number, number, number, number])[] }
>;

export const layoutFor = (aspect: number) => (isTall(aspect) ? LAYOUTS.tall : LAYOUTS.wide);
export const iconCount = (aspect: number) => Math.min(CONSTELLATION.length, layoutFor(aspect).nodes.length);

/** Node i's links back to CORE, as node indices (each stands for the link to its parent), nearest first. */
export function pathToCore(parents: readonly number[], i: number) {
  const path: number[] = [];
  for (let n = i; n >= 0 && path.length < parents.length; n = parents[n]) path.push(n);
  return path;
}

/*
 * The entrance, in shares of `reveal`: MY STACK first, then each node in content order (parents first): its link
 * draws outward from its parent, and the node materialises at the link's end and settles into place.
 */
const CORE_END = 0.2;
const FIRST_LINK = 0.18;
const LINK_SPAN = 0.1;
const NODE_DELAY = 0.05;
const NODE_SPAN = 0.14;
/** Node i's link starts on its slot, but never before its parent is half there. */
function linkStart(i: number, parents: readonly number[]): number {
  const slot = FIRST_LINK + i * Math.min(0.12, 0.49 / Math.max(1, parents.length - 1));
  const p = parents[i];
  return p < 0 ? slot : Math.max(slot, linkStart(p, parents) + NODE_DELAY + NODE_SPAN / 2);
}

/** MY STACK's share of the reveal: it shows first. */
export const coreReveal = (reveal: number) => MathUtils.smootherstep(reveal / CORE_END, 0, 1);
/** How far node i's link has drawn out from its parent (`parents`: the layout's, one per node shown). */
export const linkReveal = (reveal: number, i: number, parents: readonly number[]) =>
  MathUtils.smootherstep((reveal - linkStart(i, parents)) / LINK_SPAN, 0, 1);
/** Node i's opacity: it materialises as its link arrives. */
export const iconReveal = (reveal: number, i: number, parents: readonly number[]) =>
  MathUtils.smootherstep((reveal - linkStart(i, parents) - NODE_DELAY) / NODE_SPAN, 0, 1);

/** The layout's parent of each node. */
export const parentsOf = (layout: (typeof LAYOUTS)[keyof typeof LAYOUTS]) =>
  layout.nodes.map((n) => n[3] as number);
