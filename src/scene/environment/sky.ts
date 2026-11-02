import { MathUtils, Vector3 } from "three";

// Poly Haven "kloofendal_48d_partly_cloudy_puresky" (CC0). One photo serves as backdrop (LDR band) and lighting (1K HDR).
export const SKY_HDR = "/hdri/kloofendal_48d_partly_cloudy_puresky_1k_sea.hdr"; // lower half = mirrored sky (assets-src/scripts/sea-hdr.py)
export const SKY_BAND = {
  high: "/sky/kloofendal_48d_partly_cloudy_puresky_band_8192.jpg",
  adaptive: "/sky/kloofendal_48d_partly_cloudy_puresky_band_4096.jpg",
};
/** Elevation range covered by the band crop (degrees): horizon − 3° up to 45°. */
export const BAND_DEG = { bottom: -2.988, top: 45 };
export const ZENITH_FILL = "#7f8fb1"; // band top-row average, faded in above 45°
export const HORIZON_FILL = "#979cab"; // the band's horizon-row (0.6°) average, below the horizon
/** Fog: chosen so the tone-mapped far ocean renders as the backdrop just above the horizon (≈ rgb 124 129 148, measured on screen). */
export const HORIZON_FOG = "#868b9d";

// Sun in the photo, measured from the 1K HDR (brightest-pixel centroid): equirect u and elevation.
const PHOTO_SUN = { u: 0.5952, elevationDeg: 47.81 };
/** Yaw applied to the whole sky so its sun sits behind the arrival camera's right shoulder. */
export const SKY_YAW = MathUtils.degToRad(94);

/** three.js equirect convention: u = atan2(z, x) / 2π + 0.5, v from elevation. */
export function equirectDir(u: number, elevationDeg: number) {
  const phi = (u - 0.5) * 2 * Math.PI;
  const el = MathUtils.degToRad(elevationDeg);
  return new Vector3(Math.cos(el) * Math.cos(phi), Math.sin(el), Math.cos(el) * Math.sin(phi));
}

/** World direction of the photo's sun once the sky is rotated by SKY_YAW (three samples env maps at Rᵀ·dir). */
export const SUN = equirectDir(PHOTO_SUN.u, PHOTO_SUN.elevationDeg).applyAxisAngle(
  new Vector3(0, 1, 0),
  SKY_YAW,
);
