import { Howl, Howler } from "howler";

// Cue map grows per phase (see plan section I). Every file must be listed in ASSETS.md.
const CUES = {
  wheelCreak: { src: ["/audio/helm-creak.m4a"], volume: 0.35 },
  wheelTurning: { src: ["/audio/helm-creak-loop.m4a"], volume: 0, loop: true },
  oceanBed: { src: ["/audio/ocean-bed.m4a"], volume: 0, loop: true },
  gullsBed: { src: ["/audio/gulls-bed.m4a"], volume: 0, loop: true },
  // Sail reveal (sequences/sailReveal.ts) and the tech constellation.
  pulley: { src: ["/audio/pulley.m4a"], volume: 0.45 },
  ropeTension: { src: ["/audio/rope-tension.m4a"], volume: 0.4 },
  windGust: { src: ["/audio/wind-gust.m4a"], volume: 0.45 },
  techAppear: { src: ["/audio/tech-appear.m4a"], volume: 0.22 },
  uiSelect: { src: ["/audio/ui-select.m4a"], volume: 0.18 },
  sailRustle: { src: ["/audio/sail-rustle-loop.m4a"], volume: 0, loop: true },
  // The voyage (Phase 4): wind and water levels follow the ship's speed; the hull works now and then.
  windBed: { src: ["/audio/wind-bed.m4a"], volume: 0, loop: true },
  wakeLoop: { src: ["/audio/wake-loop.m4a"], volume: 0, loop: true },
  hullCreak: { src: ["/audio/hull-creak.m4a"], volume: 0.22 },
} satisfies Record<string, { src: string[]; volume: number; loop?: boolean }>;

export type Cue = keyof typeof CUES;

const COOLDOWN_MS = 150; // duplicate-event guard
const howls = new Map<Cue, Howl>();
const lastPlayed = new Map<Cue, number>();
/** Loops whose level follows something moving (the wheel's spin, the falling sail): their playing id and last level. */
const levels = new Map<Cue, { id: number; volume: number; rate: number }>();

// Continuous ambience beds and their levels.
const BEDS = new Map<Cue, number>([
  ["oceanBed", 0.5],
  ["gullsBed", 0.3],
]);
let ambience = false;
/** Seconds until the hull may creak again (randomised: never on a rhythm). */
let nextCreak = 12;
const smooth = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

function howl(cue: Cue) {
  let h = howls.get(cue);
  if (!h) {
    h = new Howl(CUES[cue]);
    howls.set(cue, h);
  }
  return h;
}

/** Runs a loop silently from its first audible call; only changes big enough to hear are sent on. */
function level(cue: Cue, volume: number, rate: number) {
  const h = howl(cue);
  let l = levels.get(cue);
  if (!l) {
    if (volume < 0.005) return;
    l = { id: h.play(), volume: 0, rate: 1 };
    levels.set(cue, l);
  }
  if (Math.abs(volume - l.volume) > 0.005) h.volume((l.volume = volume), l.id);
  if (Math.abs(rate - l.rate) > 0.01) h.rate((l.rate = rate), l.id);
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
    howls.forEach((h, cue) => BEDS.has(cue) || levels.has(cue) || h.stop());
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
    level("wheelTurning", volume, rate);
  },
  /**
   * The voyage's soundscape, every frame with the ship's speed (m/s): wind and the water along the hull rise with it
   * (silent at rest), the gulls drop back as she gathers way, and the hull creaks now and then when no cinematic
   * plays (`calm`). Only audible changes are sent on (see level()).
   */
  sailing(speed: number, dt: number, calm: boolean) {
    const s = smooth(speed / 22);
    level("windBed", 0.42 * s, 1);
    level("wakeLoop", 0.5 * smooth((speed - 1) / 20), 0.9 + 0.2 * s);
    if (ambience) {
      const gulls = howl("gullsBed");
      const want = (BEDS.get("gullsBed") ?? 0) * (1 - 0.65 * s);
      if (Math.abs(gulls.volume() - want) > 0.01) gulls.volume(want);
    }
    nextCreak -= dt;
    if (nextCreak <= 0) {
      nextCreak = 12 + 16 * Math.random();
      if (calm) this.play("hullCreak");
    }
  },
  /** The canvas rustle while the sail moves, called every frame with its level (silent when the sail is still). */
  sailRustle(volume: number) {
    level("sailRustle", volume, 1);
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
