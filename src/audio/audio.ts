import { Howl, Howler } from "howler";

// Cue map grows per phase (see plan section I). Every file must be listed in ASSETS.md.
const CUES = {
  wheelCreak: { src: ["/audio/placeholder-creak.wav"], volume: 0.6 },
} satisfies Record<string, { src: string[]; volume: number }>;

export type Cue = keyof typeof CUES;

const COOLDOWN_MS = 150; // duplicate-event guard
const howls = new Map<Cue, Howl>();
const lastPlayed = new Map<Cue, number>();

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
  /** Stops every playing cue. shortcut: all cues are one-shots today; exclude looping beds once ambience lands. */
  stopAll() {
    howls.forEach((h) => h.stop());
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
