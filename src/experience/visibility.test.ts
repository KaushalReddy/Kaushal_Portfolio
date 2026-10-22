import gsap from "gsap";
import { expect, test, vi } from "vitest";
import { audio } from "@/audio/audio";
import { useExp } from "./store";
import { setTabHidden } from "./visibility";

vi.mock("@/audio/audio", () => ({ audio: { suspend: vi.fn(), resume: vi.fn() } }));

test("hiding the tab pauses GSAP, audio and the frame loop; showing it restores all three", () => {
  setTabHidden(true);
  expect(gsap.globalTimeline.paused()).toBe(true);
  expect(audio.suspend).toHaveBeenCalledOnce();
  expect(useExp.getState().paused).toBe(true);

  setTabHidden(false);
  expect(gsap.globalTimeline.paused()).toBe(false);
  expect(audio.resume).toHaveBeenCalledOnce();
  expect(useExp.getState().paused).toBe(false);
});
