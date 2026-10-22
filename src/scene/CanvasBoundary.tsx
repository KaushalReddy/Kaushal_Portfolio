"use client";

import { Component, type ReactNode } from "react";
import { useExp } from "@/experience/store";

// Catches render/load errors from the 3D scene (e.g. a failed model fetch) and hands off to the error state.
export class CanvasBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.error(error);
    useExp.getState().dispatch({ type: "FAILED" });
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}
