import gsap from "gsap";
import { audio } from "@/audio/audio";
import { useExp } from "./store";

/** Hidden tab: freeze cinematics, audio and rendering; everything resumes where it stopped. */
export function setTabHidden(hidden: boolean) {
  if (hidden) {
    gsap.globalTimeline.pause();
    audio.suspend();
  } else {
    gsap.globalTimeline.resume();
    audio.resume();
  }
  useExp.getState().setPaused(hidden); // drives the Canvas frameloop ("never" while hidden)
}

export function watchTabVisibility() {
  const onChange = () => setTabHidden(document.hidden);
  document.addEventListener("visibilitychange", onChange);
  return () => document.removeEventListener("visibilitychange", onChange);
}
