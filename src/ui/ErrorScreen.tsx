"use client";

import Link from "next/link";
import { useExp } from "@/experience/store";

export function ErrorScreen() {
  return (
    <div
      role="alert"
      className="fixed inset-x-0 bottom-[calc(var(--safe-b)+2.5rem)] z-10 flex justify-center px-4"
    >
      <div className="rounded-2xl bg-white/85 px-5 py-4 text-center text-[#0b2a45] backdrop-blur">
        <p>The 3D voyage hit a problem.</p>
        <p className="mt-3 flex justify-center gap-4">
          <button
            className="min-h-11 rounded-full bg-[#0b2a45] px-5 font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0b2a45]"
            onClick={() => useExp.getState().dispatch({ type: "RETRY" })}
          >
            Retry
          </button>
          <Link href="/lite" className="inline-flex min-h-11 items-center font-semibold underline">
            View the text version
          </Link>
        </p>
      </div>
    </div>
  );
}
