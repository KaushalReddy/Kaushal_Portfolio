import { useGLTF } from "@react-three/drei";
import { useThree } from "@react-three/fiber";
import { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";

const ktx2 = new KTX2Loader().setTranscoderPath("/basis/");

/** useGLTF with Meshopt geometry and KTX2 (Basis) textures, as every model in public/models is encoded. */
export function useShipGLTF(url: string) {
  const gl = useThree((s) => s.gl);
  // Cast: drei types expect three-stdlib's copy of the same KTX2Loader class.
  return useGLTF(url, false, true, (loader) => loader.setKTX2Loader(ktx2.detectSupport(gl) as never));
}
