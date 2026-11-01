import { DataTexture, LinearFilter, RedFormat, UnsignedByteType, Vector4 } from "three";
import { island } from "@/content/island";
import { FRAME } from "@/experience/archipelago";
import type { Terrain } from "./islands";

// The project island's seabed, seen from above (docs/PLAN.md Phase 6): baked once from the island's own terrain into a
// small texture over it, so the ocean (ocean/Ocean.tsx) can shade turquoise shallows over the shelving
// sand and a broken band of surf where the sea meets the beach, following its real coastline. Like the wake: a
// texture and the area it covers; nothing per frame.

/** Texels per side and the margin (m) round the islands. */
const SIZE = 512;
const MARGIN = 80;
/** Encoded height range: −DEEP (and deeper) … +RISE metres → 0 … 1. */
const DEEP = 10;
const RISE = 2;

export const shore = {
  texture: new DataTexture(new Uint8Array(SIZE * SIZE), SIZE, SIZE, RedFormat, UnsignedByteType),
  /** The archipelago frame: origin x, z, cos and sin of its heading (world → frame in the shader). */
  frame: new Vector4(FRAME.x, FRAME.z, FRAME.cos, FRAME.sin),
  /** The area covered, in the frame: min x, min z, size (m), and 1 once baked. */
  area: new Vector4(0, 0, 1, 0),
};
shore.texture.magFilter = shore.texture.minFilter = LinearFilter;

/** Bakes the seabed under and round the island (its terrain, island-local) into the shore texture (frame coordinates). */
export function bakeShore(terrain: Terrain) {
  const span = island.radius * 1.5 + MARGIN;
  const size = 2 * span;
  const x0 = island.at[0] - span;
  const z0 = island.at[1] - span;
  const data = shore.texture.image.data as Uint8Array;
  for (let j = 0; j < SIZE; j++)
    for (let i = 0; i < SIZE; i++) {
      const x = x0 + ((i + 0.5) / SIZE) * size;
      const z = z0 + ((j + 0.5) / SIZE) * size;
      const h = terrain.height(x - island.at[0], z - island.at[1]);
      data[j * SIZE + i] = Math.round(
        (255 * Math.min(RISE, Math.max(-DEEP, h)) + 255 * DEEP) / (DEEP + RISE),
      );
    }
  shore.area.set(x0, z0, size, 1);
  shore.texture.needsUpdate = true;
}
