// Pure experience state machine: no runtime imports (content data only), unit-tested with Vitest.

import { journey } from "@/content/journey";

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
  // Projects (owner, 2026-10-29): the ship sails off and the camera rises to an aerial view (the only state here that
  // moves her), then a stationary selector where she lies still until a project is confirmed (Phase 6: docking, port).
  | { name: "projectsReveal" }
  | { name: "projectSelect"; preview?: string }
  | { name: "docking" }
  | { name: "port"; projectId?: string }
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
  projectsReveal: { name: "projectSelect" },
  docking: { name: "port" },
  contactApproach: { name: "contact" },
};

const STATION_STATE: Record<Station, ExpState> = {
  skills: { name: "techExplore" },
  journey: { name: "voyage", milestone: journey[0]?.id },
  projects: { name: "port" },
  contact: { name: "contact" },
};

const NAVIGABLE = new Set<ExpState["name"]>([
  "arrival",
  "intro",
  "sailReveal",
  "techExplore",
  "departing", // a new destination mid-departure: the ship carries on from where it is
  "voyage",
  "projectsReveal",
  "projectSelect",
  "port",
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
    // Projects: the aerial reveal from wherever she is, never a passage down the route; once under way or there, a
    // second request is a no-op (the reveal runs once).
    if (event.target === "projects")
      return state.name === "projectsReveal" || state.name === "projectSelect"
        ? state
        : { name: "projectsReveal" };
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
      if (event.type === "NEXT") return { name: "docking" };
      return state;
    case "projectSelect":
      // Previewing a project never moves her; only a confirmed destination will (Phase 6).
      if (event.type === "SELECT") return { name: "projectSelect", preview: event.id };
      if (event.type === "CLOSE") return { name: "projectSelect" };
      return state;
    case "port":
      if (event.type === "SELECT") return { name: "port", projectId: event.id };
      if (event.type === "CLOSE") return { name: "port" };
      if (event.type === "NEXT") return { name: "contactApproach" };
      return state;
    default:
      return state;
  }
}
