"use client";

import { useEffect, type RefObject } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import gsap from "gsap";
import { Vector3, type Camera, type Object3D } from "three";
import { audio } from "@/audio/audio";
import { useExp } from "@/experience/store";
import { reducedMotion } from "@/lib/motion";
import { rig } from "./CameraRig";
import { creakFor, look, orbit, orbitFit, spin } from "./controls";
import { braces } from "./ship/ropes";
import { sail } from "./ship/sail";

/** Wheel radius to the handle tips (the 1.5 m wheel), for the grab test. */
const WHEEL_RADIUS = 0.75;
const hub = new Vector3();
const creak = { volume: 0, rate: 1 };
const rustle = { volume: 0, last: 0 };
const rim = new Vector3();

/** The wheel hub's position (px, y down) and on-screen radius; the grab area is that disc. */
function wheelOnScreen(wheel: Object3D, camera: Camera, width: number, height: number) {
  wheel.getWorldPosition(hub);
  rim.set(0, WHEEL_RADIUS, 0);
  wheel.localToWorld(rim);
  hub.project(camera);
  rim.project(camera);
  const x = (hub.x * 0.5 + 0.5) * width;
  const y = (-hub.y * 0.5 + 0.5) * height;
  const radius = Math.hypot((rim.x - hub.x) * 0.5 * width, (rim.y - hub.y) * 0.5 * height);
  return { x, y, radius, visible: hub.z < 1 };
}

type Mode = "none" | "orbit" | "wheel" | "look";

/**
 * Pointer input for the camera layers and the wheel (docs/PLAN.md gesture map): drag → orbit at arrival; at the helm a
 * drag that starts on the wheel spins it, anything else looks around (mouse: the pointer's position aims the gaze).
 * One gesture owns a pointer from down to up, so a wheel drag can never orbit or look.
 */
export function Interaction({ wheel }: { wheel: RefObject<Object3D | null> }) {
  const el = useThree((s) => s.gl.domElement);
  const get = useThree((s) => s.get);

  useEffect(() => {
    const camera = () => get().camera; // read live: never re-subscribe (and drop a drag) if R3F swaps the camera
    let mode: Mode = "none";
    let pointer = -1;
    let lastX = 0;
    let lastY = 0;
    let lastT = 0;
    const stateName = () => useExp.getState().state.name;
    const local = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top, w: r.width, h: r.height };
    };
    const overWheel = (x: number, y: number, w: number, h: number) => {
      if (!wheel.current) return null;
      const s = wheelOnScreen(wheel.current, camera(), w, h);
      return s.visible && Math.hypot(x - s.x, y - s.y) <= s.radius ? s : null;
    };
    const wheelAngle = (x: number, y: number, w: number, h: number) => {
      const s = wheelOnScreen(wheel.current!, camera(), w, h);
      return Math.atan2(-(y - s.y), x - s.x); // counter-clockwise on screen
    };
    const cursor = (c: string) => {
      if (el.style.cursor !== c) el.style.cursor = c;
    };
    const idleCursor = () => cursor(stateName() === "arrival" ? "grab" : "");

    const down = (e: PointerEvent) => {
      if (!e.isPrimary || mode !== "none") return;
      const { x, y, w, h } = local(e);
      const name = stateName();
      if (name === "arrival") {
        mode = "orbit";
        orbit.grab();
        cursor("grabbing");
      } else if (name === "intro" && overWheel(x, y, w, h)) {
        mode = "wheel";
        spin.grab(wheelAngle(x, y, w, h));
        cursor("grabbing");
      } else if (name === "intro") mode = "look";
      else return;
      pointer = e.pointerId;
      el.setPointerCapture(e.pointerId);
      [lastX, lastY, lastT] = [x, y, e.timeStamp];
    };
    const move = (e: PointerEvent) => {
      const { x, y, w, h } = local(e);
      if (e.pointerId === pointer) {
        const dt = (e.timeStamp - lastT) / 1000;
        if (mode === "orbit") orbit.drag(x - lastX, y - lastY, dt, h);
        if (mode === "wheel") spin.drag(wheelAngle(x, y, w, h), dt);
        if (mode === "look" && e.pointerType !== "mouse") look.drag(x - lastX, y - lastY, w, h);
        [lastX, lastY, lastT] = [x, y, e.timeStamp];
      }
      // Mouse at the helm: the pointer's position aims the gaze (not while turning the wheel).
      if (e.pointerType === "mouse" && mode !== "wheel" && stateName() === "intro") {
        look.point((x / w) * 2 - 1, (y / h) * 2 - 1);
        if (mode === "none") cursor(overWheel(x, y, w, h) ? "grab" : "");
      }
    };
    const up = (e: PointerEvent) => {
      if (e.pointerId !== pointer) return;
      if (mode === "orbit") orbit.release(reducedMotion());
      if (mode === "wheel") spin.release(reducedMotion());
      mode = "none";
      pointer = -1;
      const { x, y, w, h } = local(e);
      if (stateName() === "intro" && e.pointerType === "mouse") cursor(overWheel(x, y, w, h) ? "grab" : "");
      else idleCursor();
    };
    // Leaving the window eases the gaze back to the helm at once; resting on an overlay (the résumé link) does after the idle delay.
    const leave = (e: PointerEvent) => {
      if (e.pointerType === "mouse" && mode === "none" && !e.relatedTarget) look.leave();
    };

    // For the reveal's swipe input, which must ignore a touch that starts on the wheel whatever order events arrive in.
    spin.hits = (cx, cy) => {
      const r = el.getBoundingClientRect();
      return stateName() === "intro" && !!overWheel(cx - r.left, cy - r.top, r.width, r.height);
    };
    // The page never scrolls (fixed canvas); drags on the canvas are the experience's, not the browser's.
    el.style.touchAction = "none";
    idleCursor();
    const unsubscribe = useExp.subscribe((s, prev) => {
      if (s.state.name === prev.state.name) return;
      // A gesture in progress ends with its state (e.g. Begin Voyage pressed mid-orbit).
      if (mode === "orbit") orbit.release(true);
      if (mode === "wheel") spin.release(reducedMotion());
      mode = "none";
      // The reveal starts from wherever the visitor was looking and eases back to centre as the camera moves off.
      if (s.state.name === "sailReveal") look.leave();
      else if (s.state.name !== "intro") look.reset();
      idleCursor();
    });
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    el.addEventListener("pointerleave", leave);

    // ?test exposes the controllers to end-to-end tests and screenshot scripts (orbitTo poses the orbit directly).
    if (new URLSearchParams(location.search).has("test"))
      Object.assign(window, {
        __helm: {
          wheelAngle: () => spin.angle,
          orbit: () => ({ az: orbit.az, el: orbit.el }),
          look: () => ({ yaw: look.yaw, pitch: look.pitch }),
          camera: () => camera().position.toArray(),
          orbitTo: (az: number, el: number) => {
            orbit.az = orbit.targetAz = az;
            orbit.el = orbit.targetEl = el;
            orbit.vAz = orbit.vEl = 0;
          },
          gsap,
          rig, // camera layers, sail and braces: posed directly by screenshot scripts
          sail,
          braces,
          r3f: get, // the R3F state (renderer, scene) for profiling scripts
          wheelOnScreen: () => {
            const r = el.getBoundingClientRect();
            const s = wheelOnScreen(wheel.current!, camera(), r.width, r.height);
            return { x: s.x + r.left, y: s.y + r.top, radius: s.radius };
          },
        },
      });

    return () => {
      unsubscribe();
      spin.hits = () => false;
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      el.removeEventListener("pointerleave", leave);
    };
  }, [el, get, wheel]);

  // Steps every layer before CameraRig reads them (mounted before it, so its frame callback runs first).
  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.1);
    const reduced = reducedMotion();
    const name = useExp.getState().state.name;
    if (name === "arrival") {
      orbit.step(dt, reduced);
      rig.orbit.az = orbit.az;
      rig.orbit.el = orbit.el;
      rig.orbit.fit = orbitFit(orbit.tanHalfWidth);
    }
    if (name === "intro" || name === "sailReveal") look.step(dt, reduced);
    rig.look.yaw = look.yaw;
    rig.look.pitch = look.pitch;
    spin.step(dt, reduced);
    // Damped, so the creak swells and fades with the wheel instead of stepping.
    creak.volume += (creakFor(Math.abs(spin.vel)).volume - creak.volume) * (1 - Math.exp(-dt * 12));
    creak.rate = creakFor(Math.abs(spin.vel)).rate;
    audio.wheelTurning(creak.volume, creak.rate);
    // Canvas rustle follows how fast the sail is moving (silent when still); a jump (skip, end pose) is a cut.
    const du = Math.abs(sail.unfurl.value - rustle.last);
    rustle.last = sail.unfurl.value;
    const speed = du < 0.2 ? du / Math.max(dt, 1e-3) : 0;
    rustle.volume += (Math.min(0.5, speed * 1.5) - rustle.volume) * (1 - Math.exp(-dt * 8));
    audio.sailRustle(rustle.volume);
    const inner = wheel.current?.getObjectByName("WheelSpin"); // the inner group: the visitor's (outer: GSAP's nudge)
    if (inner) inner.rotation.z = spin.angle;
  });

  return null;
}
