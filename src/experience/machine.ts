// Pure experience state machine: no runtime imports (content data only), unit-tested with Vitest.

import { island } from "@/content/island";
import { journey } from "@/content/journey";

/** The districts, and the harbour (a place to look round, no checkpoints): what the island overview offers. */
const districtIds = new Set<string>([...island.districts.map((d) => d.project), "harbour"]);
const checkpointIds = (district: string) =>
  new Set<string>(island.districts.find((d) => d.project === district)?.checkpoints.map((c) => c.id) ?? []);

export type Station = "skills" | "journey" | "projects" | "contact";

export type ExpState =
  | { name: "loading" }
  | { name: "error" }
  | { name: "fallback" }
  | { name: "arrival" }
  | { name: "enteringHelm" }
  | { name: "intro" }
  | { name: "sailReveal" }
  | { name: "techExplore"; selected?: string }
  | { name: "departing" }
  | { name: "voyage"; milestone?: string }
  // Projects (owner, 2026-10-30): ONE island with ONE harbour and four project districts (content/island.ts).
  /** Her one voyage: departure, a sea-mist transition, the approach and docking (sequences/voyage.ts). */
  | { name: "docking" }
  /** Docked: the island overview, a free 360° orbit round it; she lies still from here on. */
  | { name: "island" }
  /** A district explored: the camera at it, orbiting it, its checkpoints offered. */
  | { name: "district"; id: string }
  /** A checkpoint: the camera's short move to its landmark, then its feature's details. */
  | { name: "checkpoint"; district: string; id: string }
  | { name: "contactApproach" }
  | { name: "contact" }
  | { name: "travelling"; target: Station };

export type ExpEvent =
  | { type: "LOADED" }
  | { type: "FAILED" }
  | { type: "NO_WEBGL" }
  | { type: "RETRY" }
  | { type: "BEGIN_VOYAGE" }
  | { type: "REVEAL_START" }
  | { type: "SEQ_DONE"; seq: ExpState["name"]; runId: number }
  | { type: "SKIP" }
  | { type: "SELECT"; id: string }
  | { type: "CLOSE" }
  | { type: "SET_SAIL" }
  | { type: "NEXT" }
  | { type: "NAVIGATE"; target: Station }
  | { type: "RESTART" };

export const initialState: ExpState = { name: "loading" };

// States that play a cinematic sequence; SKIP is handled by the director (it completes the timeline → one SEQ_DONE).
const SEQUENCE_NEXT: Partial<Record<ExpState["name"], ExpState>> = {
  enteringHelm: { name: "intro" },
  sailReveal: { name: "techExplore" },
  departing: { name: "voyage", milestone: journey[0]?.id }, // Set Sail lands on the journey's first achievement
  docking: { name: "island" },
  contactApproach: { name: "contact" },
};

const STATION_STATE: Record<Station, ExpState> = {
  skills: { name: "techExplore" },
  journey: { name: "voyage", milestone: journey[0]?.id },
  projects: { name: "island" }, // never reached: Projects is the arrival or the overview (NAVIGATE above)
  contact: { name: "contact" },
};

const NAVIGABLE = new Set<ExpState["name"]>([
  "arrival",
  "intro",
  "sailReveal",
  "techExplore",
  "departing", // a new destination mid-departure: the ship carries on from where it is
  "voyage",
  "docking",
  "island",
  "district",
  "checkpoint",
  "contact",
  "travelling",
]);

/** Returns the same object when the event is not valid in the current state, so callers can ignore no-ops. */
export function transition(state: ExpState, event: ExpEvent): ExpState {
  // The canvas error boundary can fire from any state once the scene is up.
  if (event.type === "FAILED")
    return state.name === "fallback" || state.name === "error" ? state : { name: "error" };
  if (event.type === "NAVIGATE") {
    if (!NAVIGABLE.has(state.name)) return state;
    // Projects: the arrival (the director makes it a camera move alone once she lies docked), or, on the island, back
    // to its overview; a second request during the arrival is a no-op.
    if (event.target === "projects") {
      if (state.name === "docking" || state.name === "island") return state;
      if (state.name === "district" || state.name === "checkpoint") return { name: "island" };
      return { name: "docking" };
    }
    return { name: "travelling", target: event.target };
  }
  if (event.type === "RESTART") {
    return state.name === "loading" || state.name === "error" || state.name === "fallback"
      ? state
      : { name: "arrival" };
  }
  if (event.type === "SEQ_DONE") {
    // A late completion from a sequence the user already left (stale runIds are filtered by the director).
    if (event.seq !== state.name) return state;
    if (state.name === "travelling") return STATION_STATE[state.target];
    return SEQUENCE_NEXT[state.name] ?? state;
  }

  switch (state.name) {
    case "loading":
      if (event.type === "LOADED") return { name: "arrival" };
      if (event.type === "NO_WEBGL") return { name: "fallback" };
      return state;
    case "error":
      return event.type === "RETRY" ? { name: "loading" } : state;
    case "arrival":
      return event.type === "BEGIN_VOYAGE" ? { name: "enteringHelm" } : state;
    case "intro":
      // Scroll/swipe, the Unfurl cue or a key (ui/RevealInput); the director scrubs or plays the reveal.
      return event.type === "REVEAL_START" ? { name: "sailReveal" } : state;
    case "techExplore":
      if (event.type === "SELECT") return { name: "techExplore", selected: event.id };
      if (event.type === "CLOSE") return { name: "techExplore" };
      if (event.type === "SET_SAIL") return { name: "departing" };
      return state;
    case "voyage":
      if (event.type === "SELECT") return { name: "voyage", milestone: event.id };
      if (event.type === "CLOSE") return { name: "voyage" };
      return state;
    case "island":
      // A district chosen: the camera goes to it (she never moves).
      return event.type === "SELECT" && districtIds.has(event.id)
        ? { name: "district", id: event.id }
        : state;
    case "district":
      if (event.type === "SELECT" && checkpointIds(state.id).has(event.id))
        return { name: "checkpoint", district: state.id, id: event.id };
      if (event.type === "SELECT" && districtIds.has(event.id)) return { name: "district", id: event.id };
      if (event.type === "CLOSE") return { name: "island" };
      return state;
    case "checkpoint":
      if (event.type === "SELECT" && checkpointIds(state.district).has(event.id))
        return { name: "checkpoint", district: state.district, id: event.id };
      if (event.type === "CLOSE") return { name: "district", id: state.district };
      return state;
    default:
      return state;
  }
}
