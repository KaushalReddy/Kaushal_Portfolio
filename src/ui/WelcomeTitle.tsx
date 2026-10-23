"use client";

import { useEffect, useRef } from "react";
import { welcomeTitle } from "@/experience/sequences/enteringHelm";
import { useExp } from "@/experience/store";
import { reducedMotion } from "@/lib/motion";

// The big WELCOME ABOARD over the Begin Voyage glide, at the exact centre of the viewport. Its opacity and rise belong
// to the glide timeline (welcomeTitle, set from the camera's own progress); this only copies them to the DOM each frame.
export function WelcomeTitle() {
  const name = useExp((s) => s.state.name);
  return name === "enteringHelm" ? <Title /> : null;
}

function Title() {
  const ref = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    let frame = requestAnimationFrame(function draw() {
      const el = ref.current!;
      el.style.opacity = String(welcomeTitle.opacity);
      el.style.translate = reducedMotion() ? "" : `0 ${welcomeTitle.rise * 1.25}rem`;
      frame = requestAnimationFrame(draw);
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    // Decorative: the "Approaching the helm" live region (ui/Controls) announces the glide.
    <p
      ref={ref}
      aria-hidden
      style={{ opacity: 0 }}
      className="pointer-events-none fixed inset-0 z-10 flex items-center justify-center bg-[radial-gradient(ellipse_50%_20%_at_center,rgb(11_48_72/0.4),transparent)] px-5 text-center font-serif text-[clamp(3rem,6vw,6rem)] leading-[1.1] text-[#F5FAFF] uppercase [text-shadow:0_2px_6px_rgb(11_48_72/0.5),0_0_40px_rgb(11_48_72/0.4)] sm:whitespace-nowrap"
    >
      Welcome aboard
    </p>
  );
}
