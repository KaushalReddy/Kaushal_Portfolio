import { create } from "zustand";
import { initialState, transition, type ExpEvent, type ExpState } from "./machine";
import { HIGH, STEPS, detectStep, type Profile } from "./quality";

type ExpStore = {
  state: ExpState;
  dispatch: (event: ExpEvent) => void;
  // Flags outside the machine (docs/PLAN.md).
  muted: boolean;
  paused: boolean;
  /** Index into the quality ladder (quality.ts STEPS); 0 = high. */
  step: number;
  setMuted: (muted: boolean) => void;
  setPaused: (paused: boolean) => void;
  setStep: (step: number) => void;
};

// Read with useExp(selector) in React; read with useExp.getState() inside useFrame to avoid re-renders.
export const useExp = create<ExpStore>()((set, get) => ({
  state: initialState,
  dispatch: (event) => {
    const next = transition(get().state, event);
    if (next !== get().state) set({ state: next });
  },
  muted: false,
  paused: false,
  // Detected up front so the first scene render already loads the right assets (server render: "high", never used).
  step: typeof window === "undefined" ? HIGH : detectStep(),
  setMuted: (muted) => set({ muted }),
  setPaused: (paused) => set({ paused }),
  setStep: (step) => set({ step }),
}));

/** The active quality profile (read in useFrame via useExp.getState()). */
export const profileOf = (s: { step: number }): Profile => STEPS[s.step];
