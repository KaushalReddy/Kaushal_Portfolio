import { Howl, Howler } from "howler";

// Cue map grows per phase (see plan section I). Every file must be listed in ASSETS.md.
const CUES = {
  wheelCreak: { src: ["/audio/helm-creak.m4a"], volume: 0.35 },
  wheelTurning: { src: ["/audio/helm-creak-loop.m4a"], volume: 0, loop: true },
  oceanBed: { src: ["/audio/ocean-bed.m4a"], volume: 0, loop: true },
  gullsBed: { src: ["/audio/gulls-bed.m4a"], volume: 0, loop: true },
} satisfies Record<string, { src: string[]; volume: number; loop?: boolean }>;

export type Cue = keyof typeof CUES;

const COOLDOWN_MS = 150; // duplicate-event guard
const howls = new Map<Cue, Howl>();
const lastPlayed = new Map<Cue, number>();
let turning: { id: number; volume: number; rate: number } | undefined;

// Continuous ambience beds and their levels.
const BEDS = new Map<Cue, number>([
  ["oceanBed", 0.5],
  ["gullsBed", 0.3],
]);
let ambience = false;

function howl(cue: Cue) {
  let h = howls.get(cue);
  if (!h) {
    h = new Howl(CUES[cue]);
    howls.set(cue, h);
  }
  return h;
}

export const audio = {
  /** Start fetching all cues; Howler unlocks the AudioContext on the first user gesture. */
  load() {
    (Object.keys(CUES) as Cue[]).forEach(howl);
  },
  play(cue: Cue) {
    const now = performance.now();
    if (now - (lastPlayed.get(cue) ?? -Infinity) < COOLDOWN_MS) return;
    lastPlayed.set(cue, now);
    howl(cue).play();
  },
  /** Stops every playing one-shot; the ambience beds keep going (stopAmbience ends them). */
  stopAll() {
    howls.forEach((h, cue) => BEDS.has(cue) || cue === "wheelTurning" || h.stop());
  },
  /**
   * Ocean and gulls, continuous from page load. Browsers keep audio locked until the first click, tap or key press;
   * Howler unlocks it then, and the beds fade in from there. Idempotent.
   */
  startAmbience() {
    if (ambience) return;
    ambience = true;
    BEDS.forEach((volume, cue) => {
      const bed = howl(cue);
      bed.play();
      bed.fade(0, volume, 2000);
    });
  },
  /**
   * The wheel's turning creak, called every frame with its level (controls.ts creakFor). The loop runs silently from
   * the first call; only changes big enough to hear are sent on.
   */
  wheelTurning(volume: number, rate: number) {
    const h = howl("wheelTurning");
    if (!turning) {
      if (volume < 0.005) return;
      turning = { id: h.play(), volume: 0, rate: 1 };
    }
    if (Math.abs(volume - turning.volume) > 0.005) h.volume((turning.volume = volume), turning.id);
    if (Math.abs(rate - turning.rate) > 0.01) h.rate((turning.rate = rate), turning.id);
  },
  // Howler.ctx exists once the first Howl is created; before that there is nothing to suspend.
  suspend() {
    void Howler.ctx?.suspend();
  },
  resume() {
    void Howler.ctx?.resume();
  },
  setMuted(muted: boolean) {
    Howler.mute(muted);
  },
};
