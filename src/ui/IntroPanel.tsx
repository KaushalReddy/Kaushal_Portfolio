"use client";

import { useEffect, useRef } from "react";
import { contact } from "@/content/contact";
import { profile } from "@/content/profile";
import { unfurlSail } from "@/experience/director";
import { revealUi } from "@/experience/sequences/sailReveal";
import { useExp } from "@/experience/store";
import { useAnimationFrame } from "@/lib/useAnimationFrame";
import { screenBox } from "@/scene/bleed";

// The introduction at the helm (docs/PLAN.md "Intro panel"), shown once the glide lands: four zones framing the wheel,
// no card. Top left name + tagline, top right details, bottom left summary, bottom right résumé (and, with the sail
// reveal's cue). Phones stack identity at the top and the rest at the bottom, without the details label (the summary
// opens with the same words). CSS reveal in reading order; during the sail reveal its opacity follows the scroll
// (sequences/sailReveal.ts revealUi.intro), so it fades as the camera leaves and returns if the visitor scrolls back.
// Only the link and the cue take pointer input, so drags and scrolls reach the scene.
export function IntroPanel() {
  const name = useExp((s) => s.state.name);
  if (name !== "intro" && name !== "sailReveal") return null;
  return <Intro shown={name === "intro"} />;
}

// Each zone fades and rises in after the one before; reduced motion shows them at once.
const line =
  "transition-[opacity,translate] duration-700 ease-out starting:translate-y-2 starting:opacity-0 motion-reduce:transition-none";

function Intro({ shown }: { shown: boolean }) {
  const ref = useRef<HTMLElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  useEffect(() => ref.current?.focus({ preventScroll: true }), []);
  useAnimationFrame(() => {
    if (wrap.current) wrap.current.style.opacity = String(revealUi.intro);
  }, !shown);

  const [label, ...details] = profile.details;
  return (
    <div ref={wrap} inert={!shown} style={screenBox} className="pointer-events-none z-10">
      {/* Faint Deep Ocean only where text sits: hazes behind the two top zones, fades at the left and bottom edges. */}
      <div
        aria-hidden
        className={`pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_40%_36%_at_0%_0%,rgb(11_48_72/0.4),transparent),radial-gradient(ellipse_28%_26%_at_100%_0%,rgb(11_48_72/0.35),transparent),linear-gradient(90deg,rgb(11_48_72/0.2),transparent_35%),linear-gradient(0deg,rgb(11_48_72/0.22),transparent_30%)] transition-opacity duration-700 starting:opacity-0 motion-reduce:transition-none`}
      />
      <section
        ref={ref}
        tabIndex={-1}
        aria-labelledby="intro-name"
        className={`pointer-events-none absolute inset-0 flex flex-col px-5 pt-[calc(var(--safe-t)+4rem)] pb-[calc(var(--safe-b)+1.25rem)] text-[#DCEAF2] outline-none [text-shadow:0_1px_2px_rgb(11_48_72/0.6),0_0_6px_rgb(11_48_72/0.45),0_0_18px_rgb(11_48_72/0.3)] sm:grid sm:grid-cols-2 sm:grid-rows-[auto_1fr_auto] sm:gap-x-10 sm:px-10 sm:pt-[calc(var(--safe-t)+2.5rem)] sm:pb-[calc(var(--safe-b)+2rem)] lg:px-14 lg:pt-[calc(var(--safe-t)+3rem)] lg:pb-[calc(var(--safe-b)+3rem)]`}
      >
        <div className="sm:col-start-1 sm:row-start-1">
          <h2 id="intro-name" className="overflow-hidden pb-1">
            <span className="block text-[min(clamp(3rem,5.5vw,5.5rem),11vh)] leading-[0.98] font-semibold tracking-[-0.03em] text-[#F5FAFF] uppercase transition-[opacity,translate] duration-900 ease-out starting:translate-y-full starting:opacity-0 motion-reduce:transition-none">
              {/* One word per line: KAUSHAL / REDDY */}
              {profile.name.split(" ").map((word) => (
                <span key={word} className="block">
                  {word}
                </span>
              ))}
            </span>
          </h2>
          {profile.tagline && (
            <p className={`${line} mt-3 font-serif text-lg text-[#D8BC87] italic delay-300 lg:text-xl`}>
              {profile.tagline}
            </p>
          )}
        </div>

        <div aria-hidden className="flex-1 sm:hidden" />

        <div
          className={`${line} text-[0.8rem] leading-relaxed delay-450 sm:col-start-2 sm:row-start-1 sm:mt-16 sm:justify-self-end sm:text-right`}
        >
          <p className="hidden text-[0.8rem] font-semibold tracking-[0.12em] text-[#8BE0EC] uppercase sm:block">
            {label}
          </p>
          {details.map((d) => (
            <p key={d} className="mt-0.5">
              {d}
            </p>
          ))}
        </div>

        {profile.introduction && (
          <p
            className={`${line} mt-3 max-w-[34rem] text-sm leading-relaxed sm:text-[0.95rem] delay-600 sm:col-start-1 sm:row-start-3 sm:mt-0 sm:self-end lg:text-base`}
          >
            {profile.introduction}
          </p>
        )}

        <div
          className={`${line} delay-800 sm:col-start-2 sm:row-start-3 sm:flex sm:flex-col sm:items-end sm:self-end sm:justify-self-end`}
        >
          {contact.resume && (
            <a
              href={contact.resume}
              target="_blank"
              rel="noopener"
              className="pointer-events-auto mt-2 inline-flex min-h-11 items-center gap-1.5 text-sm font-medium tracking-[0.2em] text-[#F5FAFF] uppercase underline decoration-[#D8BC87] decoration-1 underline-offset-[6px] hover:text-[#8BE0EC] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#8BE0EC] sm:mt-0"
            >
              View résumé
              <span aria-hidden className="tracking-normal">
                ↗
              </span>
              <span className="sr-only">(PDF, opens in a new tab)</span>
            </a>
          )}
          {/* The cue is also the Unfurl button: pressing it plays the reveal (the keyboard and reduced-motion path). */}
          <button
            type="button"
            onClick={unfurlSail}
            className="pointer-events-auto mt-1.5 flex min-h-11 cursor-pointer items-center gap-1.5 text-xs font-medium tracking-[0.18em] text-[#8BE0EC] uppercase hover:text-[#F5FAFF] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#8BE0EC] sm:mt-0"
          >
            {/* Touch screens swipe (up) where mice scroll (down); only one wording is ever shown or read. */}
            <span className="pointer-coarse:hidden">Scroll to unfurl the sail</span>
            <span className="hidden pointer-coarse:inline">Swipe up to unfurl the sail</span>
            <span className="sr-only">, or press to unfurl it</span>
            <span
              aria-hidden
              className="animate-cue tracking-normal motion-reduce:animate-none pointer-coarse:hidden"
            >
              ↓
            </span>
            <span
              aria-hidden
              className="hidden animate-cue tracking-normal motion-reduce:animate-none pointer-coarse:inline"
            >
              ↑
            </span>
          </button>
        </div>
      </section>
    </div>
  );
}
