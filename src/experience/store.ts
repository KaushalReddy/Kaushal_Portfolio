import { create } from "zustand";
import { initialState, transition, type ExpEvent, type ExpState } from "./machine";
import type { Quality } from "./quality";

type ExpStore = {
  state: ExpState;
  dispatch: (event: ExpEvent) => void;
  // Flags outside the machine (docs/PLAN.md).
  muted: boolean;
  quality: Quality;
  setMuted: (muted: boolean) => void;
  setQuality: (quality: Quality) => void;
};

// Read with useExp(selector) in React; read with useExp.getState() inside useFrame to avoid re-renders.
export const useExp = create<ExpStore>()((set, get) => ({
  state: initialState,
  dispatch: (event) => {
    const next = transition(get().state, event);
    if (next !== get().state) set({ state: next });
  },
  muted: false,
  quality: "high",
  setMuted: (muted) => set({ muted }),
  setQuality: (quality) => set({ quality }),
}));
