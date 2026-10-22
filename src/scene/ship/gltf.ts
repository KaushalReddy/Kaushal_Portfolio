import { useGLTF } from "@react-three/drei";
import { useThree } from "@react-three/fiber";
import type { WebGLRenderer } from "three";
import { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";

const ktx2 = new KTX2Loader().setTranscoderPath("/basis/");

/** The shared KTX2 (Basis) loader, configured for this renderer's compressed formats. */
export const ktx2For = (gl: WebGLRenderer) => ktx2.detectSupport(gl);

/** useGLTF with Meshopt geometry and KTX2 (Basis) textures, as every model in public/models is encoded. */
export function useShipGLTF(url: string) {
  const gl = useThree((s) => s.gl);
  // Cast: drei types expect three-stdlib's copy of the same KTX2Loader class.
  return useGLTF(url, false, true, (loader) => loader.setKTX2Loader(ktx2For(gl) as never));
}
