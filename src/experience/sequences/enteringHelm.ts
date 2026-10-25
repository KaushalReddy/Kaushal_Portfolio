import gsap from "gsap";
import { MathUtils, Vector3, type Object3D } from "three";
import type { Cue } from "@/audio/audio";
import { rig } from "@/scene/CameraRig";
import { dissolve } from "@/scene/ship/dissolve";
import { ARRIVAL_CAMERA, HELM_CAMERA } from "./cameras";
import { AT_REST, glideEase, glidePath, type GlideStart } from "./glide";

export { ARRIVAL_CAMERA, HELM_CAMERA, MAST_CAMERA } from "./cameras";

/** The big WELCOME ABOARD over the glide (ui/WelcomeTitle reads it each frame): opacity 0–1, rise 1 → 0 → -1. */
export const welcomeTitle = { opacity: 0, rise: 1 };

/** Fades in as the camera sets off, holds through most of the journey, gone before the landing (p = glide progress). */
export function welcomeTitleAt(p: number, out = welcomeTitle) {
  const fadeIn = MathUtils.smoothstep(p, 0, 0.15);
  const fadeOut = MathUtils.smoothstep(p, 0.7, 0.92);
  out.opacity = fadeIn * (1 - fadeOut);
  out.rise = 1 - fadeIn - fadeOut;
  return out;
}

export function resetToArrival(wheel: Object3D) {
  rig.position.copy(ARRIVAL_CAMERA.position);
  rig.target.copy(ARRIVAL_CAMERA.target);
  rig.fov = ARRIVAL_CAMERA.fov;
  rig.anchor = 0;
  rig.orbit.az = rig.orbit.el = 0;
  rig.orbit.fit = 1;
  dissolve.value = 0;
  welcomeTitleAt(0);
  wheel.rotation.z = 0;
}

const forward = new Vector3();

/**
 * One continuous glide from wherever the visitor has orbited to (`from`) to the helm (glide.ts); the wheel nudges as it
 * lands. The ship never moves. One ease drives position, view, FOV, the proximity dissolve, the welcome title and the hand-over to the ship.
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
    welcomeTitleAt(shot.p); // same progress as the camera, so title and shot stay one motion (and a skip clears it)
  };
  rig.orbit.az = rig.orbit.el = 0; // the orbit now lives in the path
  rig.orbit.fit = 1;
  place(); // this frame already, before GSAP's first tick: no one-frame jump
  const landing = duration - 0.6;
  return gsap
    .timeline()
    .to(shot, { p: 1, duration, ease: glideEase((path.speed0 * duration) / path.length), onUpdate: place }, 0)
    .call(() => play("wheelCreak"), [], landing)
    .to(wheel.rotation, { z: -0.5, duration: 0.9, ease: "back.out(1.6)" }, landing);
}
