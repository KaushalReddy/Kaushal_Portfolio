import { create } from "zustand";
import { initialState, transition, type ExpEvent, type ExpState } from "./machine";

type ExpStore = {
  state: ExpState;
  dispatch: (event: ExpEvent) => void;
};

// Read with useExp(selector) in React; read with useExp.getState() inside useFrame to avoid re-renders.
export const useExp = create<ExpStore>()((set, get) => ({
  state: initialState,
  dispatch: (event) => {
    const next = transition(get().state, event);
    if (next !== get().state) set({ state: next });
  },
}));
