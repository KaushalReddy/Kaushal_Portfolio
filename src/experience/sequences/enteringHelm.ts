import gsap from "gsap";
import { MathUtils, Vector3, type Object3D } from "three";
import type { Cue } from "@/audio/audio";
import { rig } from "@/scene/CameraRig";
import { dissolve } from "@/scene/ship/dissolve";
import { ARRIVAL_CAMERA, HELM_CAMERA } from "./cameras";
import { AT_REST, glideEase, glidePath, type GlideStart } from "./glide";

export { ARRIVAL_CAMERA, HELM_CAMERA, MAST_CAMERA } from "./cameras";

export function resetToArrival(wheel: Object3D) {
  rig.position.copy(ARRIVAL_CAMERA.position);
  rig.target.copy(ARRIVAL_CAMERA.target);
  rig.fov = ARRIVAL_CAMERA.fov;
  rig.anchor = 0;
  rig.orbit.az = rig.orbit.el = 0;
  dissolve.value = 0;
  wheel.rotation.z = 0;
}

const forward = new Vector3();

/**
 * One continuous glide from wherever the visitor has orbited to (`from`) to the helm (glide.ts); the wheel nudges as it
 * lands. The ship never moves. One ease drives position, view, FOV, the proximity dissolve and the hand-over to the ship.
 */
export function enteringHelm(wheel: Object3D, play: (cue: Cue) => void, from: GlideStart = AT_REST) {
  const shot = { p: 0 };
  const path = glidePath(from);
  const { duration } = path;
  const place = () => {
    path.point(shot.p, rig.position);
    rig.target.copy(rig.position).addScaledVector(path.view(shot.p, forward), 10);
    rig.fov = MathUtils.lerp(ARRIVAL_CAMERA.fov, HELM_CAMERA.fov, shot.p);
    rig.anchor = shot.p; // world-fixed at the start, carried by the ship on arrival
    dissolve.value = path.dissolve(shot.p); // 0 at both ends, so a skip or the landing leaves it off
  };
  rig.orbit.az = rig.orbit.el = 0; // the orbit now lives in the path
  place(); // this frame already, before GSAP's first tick: no one-frame jump
  const landing = duration - 0.6;
  return gsap
    .timeline()
    .to(shot, { p: 1, duration, ease: glideEase((path.speed0 * duration) / path.length), onUpdate: place }, 0)
    .call(() => play("wheelCreak"), [], landing)
    .to(wheel.rotation, { z: -0.5, duration: 0.9, ease: "back.out(1.6)" }, landing);
}
