"use client";

import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { audio } from "@/audio/audio";
import { TECH_GROUPS, stackOverview, tech } from "@/content/tech";
import type { Tech } from "@/content/types";
import { useExp } from "@/experience/store";
import { reducedMotion } from "@/lib/motion";
import { useAnimationFrame } from "@/lib/useAnimationFrame";
import {
  CONSTELLATION,
  STACK_ID,
  constellation,
  isTall,
  layoutFor,
  parentsOf,
  pathToCore,
} from "@/scene/tech/icons";
import { screenBox } from "@/scene/bleed";

// The DOM half of the tech constellation: one real button over each 3D node and over MY STACK (focus, Enter and
// Space, touch, a name on hover or focus), the thin curved links of the network (each node to its parent, back to
// MY STACK), the MY STACK label, and a small description at the bottom centre.
// Everything follows the scene each frame (constellation.screen / core) without React state; GSAP crossfades the
// description. One selection at a time; Esc or a click elsewhere closes it. The network draws out during the sail
// reveal; the rest is techExplore's.

/** Description opacity: GSAP's, read each frame. */
const detail = { opacity: 0 };
/** The disc drawn round each logo is 84 % of its quad (scene/tech/Constellation.tsx). */
const DISC = 0.42;
const CYAN = "#8BE0EC";

type Point = { x: number; y: number };
type Node = Point & { size: number };

/**
 * The link from parent `b` to node `a` as a quadratic curve, disc edge to disc edge: it bows gently away from the
 * sail (the mast camera's aim, near the screen centre), so links run round the canvas rather than across it.
 */
function linkPath(b: Node, a: Node, view: { w: number; h: number }) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const len = Math.hypot(dx, dy) || 1;
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2;
  let nx = -dy / len;
  let ny = dx / len;
  if (nx * (mx - view.w / 2) + ny * (my - view.h * 0.55) < 0) [nx, ny] = [-nx, -ny];
  const bow = Math.min(0.1 * len, 28); // a restrained curve: links are short and stay off the sail
  const cx = mx + nx * bow;
  const cy = my + ny * bow;
  const end = (p: Node) => {
    const l = Math.hypot(cx - p.x, cy - p.y) || 1;
    const r = p.size * DISC + 3;
    return `${p.x + ((cx - p.x) * r) / l} ${p.y + ((cy - p.y) * r) / l}`;
  };
  return `M${end(b)} Q${cx} ${cy} ${end(a)}`;
}

export function TechConstellation() {
  const state = useExp((s) => s.state);
  const [parents] = useState(() =>
    parentsOf(layoutFor(innerWidth / innerHeight)).slice(0, CONSTELLATION.length),
  );
  // Departing, or on the way back to Skills: only the network, fading out or in with the 3D nodes (its lines follow
  // constellation.depart), so the lines never pop in after the nodes (owner, 2026-10-30); no buttons until there.
  const toSkills = state.name === "travelling" && state.target === "skills";
  if (state.name !== "techExplore" && state.name !== "sailReveal" && state.name !== "departing" && !toSkills)
    return null;
  const selected = state.name === "techExplore" ? state.selected : undefined;
  return (
    <div style={screenBox} className="pointer-events-none z-10">
      <Network parents={parents} selected={selected} />
      {state.name === "techExplore" && <Explore parents={parents} selected={selected} />}
    </div>
  );
}

/** The links (each node to its parent) and the MY STACK label: decoration over the 3D nodes, hidden from assistive tech. */
function Network({ parents, selected }: { parents: number[]; selected?: string }) {
  const core = useRef<HTMLSpanElement>(null);
  const links = useRef<(SVGPathElement | null)[]>([]);
  const glows = useRef<(SVGPathElement | null)[]>([]);
  const pulses = useRef<(SVGPathElement | null)[]>([]);
  /** Per link, eased emphasis: 0 at rest, 1 hovered, 2 on the selected node's path to MY STACK. */
  const emphasis = useRef(parents.map(() => 0));
  /** Eased 0 … 1 while a node is selected: the links off its path recede. */
  const focus = useRef(0);
  const last = useRef(0);
  const chosen = CONSTELLATION.findIndex((t, i) => i < parents.length && t.id === selected);
  const path = pathToCore(parents, chosen);
  const still = reducedMotion();

  useAnimationFrame((now) => {
    const k = 1 - Math.exp(-Math.min(now - (last.current || now), 100) / 100);
    last.current = now;
    const c = constellation.core;
    const view = { w: innerWidth, h: innerHeight };
    focus.current += ((chosen >= 0 ? 1 : 0) - focus.current) * k;
    if (core.current) {
      core.current.style.opacity = String(c.opacity);
      core.current.style.translate = `calc(${c.x}px - 50%) calc(${c.y}px - 50%)`;
    }
    parents.forEach((p, i) => {
      const line = links.current[i];
      const glow = glows.current[i];
      const pulse = pulses.current[i];
      if (!line || !glow || !pulse) return;
      const a = constellation.screen[i];
      const b = p < 0 ? c : constellation.screen[p];
      // Drawn outward from the parent as the reveal reaches it (constellation.screen[i].link).
      const draw = a && b ? Math.min(a.link, b.opacity) : 0;
      const onPath = path.includes(i);
      for (const el of [line, glow, pulse]) el.setAttribute("visibility", draw > 0 ? "visible" : "hidden");
      if (!a || !b || draw <= 0) return;
      const target = onPath ? 2 : constellation.hover === i ? 1 : 0;
      const e = (emphasis.current[i] += (target - emphasis.current[i]) * k);
      const dim = (1 - 0.55 * focus.current * (onPath ? 0 : 1)) * (1 - constellation.depart);
      const d = linkPath(b, a, view);
      for (const el of [line, glow, pulse]) el.setAttribute("d", d);
      line.style.strokeDashoffset = glow.style.strokeDashoffset = String(1 - draw);
      // Vivid at rest so they never melt into the sky (owner, 2026-10-25): a cyan line over a Deep Ocean outline that
      // separates it from light sky and cream canvas; hover and the selected path get brighter and thicker still.
      line.style.strokeOpacity = String(Math.min(1, 0.85 + 0.075 * e) * dim);
      line.style.strokeWidth = String(1.6 + 0.35 * e);
      glow.style.strokeOpacity = String((0.5 + 0.1 * e) * dim);
      glow.style.strokeWidth = String(3.8 + 0.4 * e);
      // A soft light travelling out from MY STACK along the selected path (none with reduced motion).
      const lit = onPath && !still ? Math.min(1, e - 1) : 0;
      pulse.style.strokeOpacity = String(0.8 * Math.max(0, lit) * draw);
      pulse.style.strokeDashoffset = String(1 - ((now / 2200 + 0.15 * path.indexOf(i)) % 1));
    });
  });

  return (
    <>
      <svg aria-hidden className="absolute inset-0 size-full">
        {parents.map((_, i) => (
          <g key={i} stroke={CYAN} strokeLinecap="round" fill="none">
            <path
              ref={(l) => {
                glows.current[i] = l;
              }}
              pathLength={1}
              strokeDasharray="1 1"
              stroke="#0B3048"
              strokeWidth={3.6}
              visibility="hidden"
            />
            <path
              ref={(l) => {
                links.current[i] = l;
              }}
              pathLength={1}
              strokeDasharray="1 1"
              visibility="hidden"
            />
            <path
              ref={(l) => {
                pulses.current[i] = l;
              }}
              pathLength={1}
              stroke="#F5FAFF"
              strokeDasharray="0.07 0.93"
              strokeWidth={2.4}
              strokeOpacity={0}
              visibility="hidden"
            />
          </g>
        ))}
      </svg>
      <span
        ref={core}
        aria-hidden
        style={{ opacity: 0 }}
        className="absolute top-0 left-0 text-center text-[0.6rem] leading-[1.35] font-semibold tracking-[0.2em] text-[#F5FAFF] [text-shadow:0_1px_3px_rgb(11_48_72/0.8)]"
      >
        MY
        <br />
        STACK
      </span>
    </>
  );
}

function Explore({ parents, selected }: { parents: number[]; selected?: string }) {
  const dispatch = useExp((s) => s.dispatch);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const coreButton = useRef<HTMLButtonElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const explore = useRef<HTMLButtonElement>(null);
  const [listOpen, setListOpen] = useState(false);
  // Portrait (phones): the network sits low, within thumb reach, so the description opens at the top instead.
  const [tall] = useState(() => isTall(innerWidth / innerHeight));
  // The description on screen lags the selection while the old one fades out.
  const [shown, setShown] = useState<string | null>(null);
  const shownRef = useRef<string | null>(null);
  const icons = CONSTELLATION.slice(0, parents.length);

  const box = useRef<HTMLElement>(null);

  useAnimationFrame(() => {
    buttons.current.forEach((b, i) => {
      const s = constellation.screen[i];
      if (!b) return;
      if (!s) return void (b.style.visibility = "hidden");
      const size = Math.max(44, s.size * 2 * DISC);
      b.style.visibility = s.opacity > 0.5 ? "" : "hidden";
      b.style.width = b.style.height = `${size}px`;
      b.style.translate = `${s.x - size / 2}px ${s.y - size / 2}px`;
    });
    const c = constellation.core;
    if (coreButton.current) {
      const size = Math.max(44, c.size * 2 * DISC);
      coreButton.current.style.width = coreButton.current.style.height = `${size}px`;
      coreButton.current.style.translate = `${c.x - size / 2}px ${c.y - size / 2}px`;
    }
    if (box.current) box.current.style.opacity = String(detail.opacity);
  });

  // Selection changes: the old description fades out, the new one in (instant with reduced motion).
  useEffect(() => {
    if (selected === undefined && shownRef.current === null) return;
    const t = (s: number) => (reducedMotion() ? 0 : s);
    const tl = gsap.timeline();
    if (shownRef.current) tl.to(detail, { opacity: 0, duration: t(0.15), ease: "power1.in" });
    tl.call(() => {
      shownRef.current = selected ?? null;
      setShown(selected ?? null);
    });
    if (selected) tl.to(detail, { opacity: 1, duration: t(0.3), ease: "power1.out" }, `+=${t(0.03)}`);
    return () => {
      tl.kill();
    };
  }, [selected]);
  useEffect(
    () => () => {
      gsap.killTweensOf(detail);
      detail.opacity = 0;
    },
    [],
  );

  const close = (refocus: boolean) => {
    dispatch({ type: "CLOSE" });
    if (refocus) opener.current?.focus();
  };
  const select = (id: string, from: HTMLElement) => {
    if (id === selected) return close(true);
    opener.current = from;
    audio.play("uiSelect");
    dispatch({ type: "SELECT", id });
  };

  // Arriving from the reveal, focus was on the (now gone) intro: start keyboard users at the first icon.
  useEffect(() => {
    const id = setTimeout(() => {
      if (!document.activeElement || document.activeElement === document.body)
        buttons.current[0]?.focus({ preventScroll: true });
    }, 100);
    return () => clearTimeout(id);
  }, []);

  // Esc closes the description (focus back to its node), then the list; a click or tap elsewhere closes both.
  useEffect(() => {
    if (!selected && !listOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (selected) close(true);
      else setListOpen(false);
    };
    const onDown = (e: PointerEvent) => {
      if ((e.target as Element | null)?.closest?.("[data-tech-ui]")) return;
      if (selected) close(false);
      setListOpen(false);
    };
    addEventListener("keydown", onKey);
    addEventListener("pointerdown", onDown, true);
    return () => {
      removeEventListener("keydown", onKey);
      removeEventListener("pointerdown", onDown, true);
    };
  });

  const item = shown === STACK_ID ? stackOverview : shown ? tech.find((t) => t.id === shown) : undefined;
  const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#8BE0EC]";
  return (
    <>
      <ul aria-label="Technologies">
        <li>
          <button
            ref={coreButton}
            type="button"
            data-tech-ui
            aria-pressed={selected === STACK_ID}
            aria-controls={selected === STACK_ID ? "tech-detail" : undefined}
            onPointerEnter={() => (constellation.coreHover = true)}
            onPointerLeave={() => (constellation.coreHover = false)}
            onFocus={() => (constellation.coreHover = true)}
            onBlur={() => (constellation.coreHover = false)}
            onClick={(e) => select(STACK_ID, e.currentTarget)}
            className={`pointer-events-auto absolute top-0 left-0 cursor-pointer rounded-full ${focusRing}`}
          >
            <span className="sr-only">{stackOverview.name}</span>
          </button>
        </li>
        {icons.map((t, i) => (
          <li key={t.id}>
            <button
              ref={(b) => {
                buttons.current[i] = b;
              }}
              type="button"
              data-tech-ui
              aria-pressed={selected === t.id}
              aria-controls={selected === t.id ? "tech-detail" : undefined}
              onPointerEnter={() => (constellation.hover = i)}
              onPointerLeave={() => constellation.hover === i && (constellation.hover = -1)}
              onFocus={() => (constellation.hover = i)}
              onBlur={() => constellation.hover === i && (constellation.hover = -1)}
              onClick={(e) => select(t.id, e.currentTarget)}
              style={{ visibility: "hidden" }}
              className={`group pointer-events-auto absolute top-0 left-0 cursor-pointer rounded-full ${focusRing}`}
            >
              {/* The name under the icon on hover or focus (a selected one is named in its description). */}
              <span className="absolute top-full left-1/2 mt-1 -translate-x-1/2 text-[0.7rem] font-semibold tracking-[0.16em] whitespace-nowrap text-[#F5FAFF] uppercase opacity-0 transition-opacity duration-200 [text-shadow:0_1px_3px_rgb(11_48_72/0.8)] group-hover:opacity-100 group-focus-visible:opacity-100 group-aria-pressed:opacity-0">
                {t.name}
              </span>
            </button>
          </li>
        ))}
      </ul>

      {item && (
        // Bottom centre, in the open water below the sail: above the corner controls on narrower screens, between
        // them from lg up. Portrait screens put it at the top, clear of the network below.
        <section
          ref={box}
          key={shown}
          id="tech-detail"
          data-tech-ui
          aria-labelledby="tech-detail-name"
          style={{ opacity: 0 }}
          className={`pointer-events-auto absolute inset-x-0 mx-auto w-[min(26rem,calc(100vw-2rem))] rounded-md border border-[#8BE0EC]/30 bg-[#0B3048]/80 py-2.5 pr-1.5 pl-3.5 text-[#DCEAF2] backdrop-blur-md ${
            tall
              ? "top-[calc(var(--safe-t)+4.25rem)]"
              : "bottom-[calc(var(--safe-b)+4.75rem)] lg:bottom-[calc(var(--safe-b)+1.75rem)]"
          }`}
        >
          <Description item={item} onClose={() => close(true)} />
        </section>
      )}

      <div
        data-tech-ui
        className="pointer-events-auto absolute bottom-[calc(var(--safe-b)+1.25rem)] left-[calc(var(--safe-l)+1rem)] sm:bottom-[calc(var(--safe-b)+1.75rem)] sm:left-[calc(var(--safe-l)+2.5rem)] lg:left-[calc(var(--safe-l)+3.5rem)]"
      >
        <button
          ref={explore}
          type="button"
          aria-expanded={listOpen}
          aria-controls="all-skills"
          onClick={() => setListOpen((o) => !o)}
          className="flex min-h-11 items-center gap-1.5 text-xs font-medium tracking-[0.18em] text-[#8BE0EC] uppercase [text-shadow:0_1px_3px_rgb(11_48_72/0.8)] hover:text-[#F5FAFF] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#8BE0EC]"
        >
          Explore all skills
          <span aria-hidden className="tracking-normal">
            ↗
          </span>
        </button>
        {listOpen && (
          <div
            id="all-skills"
            data-own-scroll
            // Compact (owner, 2026-10-25): each group is one wrapped row, its label inline before its skills.
            className="absolute bottom-full left-0 mb-2 max-h-[45vh] w-[min(24rem,calc(100vw-2rem))] overflow-y-auto overscroll-contain rounded-md border border-[#8BE0EC]/30 bg-[#0B3048]/85 px-3 py-2 text-[#DCEAF2] backdrop-blur-md"
          >
            {(Object.keys(TECH_GROUPS) as Tech["group"][]).map((g) => (
              <section
                key={g}
                aria-label={TECH_GROUPS[g]}
                className="flex flex-wrap items-center gap-x-0.5 border-t border-[#8BE0EC]/15 py-0.5 first:border-t-0"
              >
                <h3 className="mr-1.5 text-[0.62rem] font-semibold tracking-[0.14em] text-[#8BE0EC] uppercase">
                  {TECH_GROUPS[g]}
                </h3>
                <ul className="contents">
                  {tech
                    .filter((t) => t.group === g)
                    .map((t) => (
                      <li key={t.id}>
                        <button
                          type="button"
                          aria-pressed={selected === t.id}
                          onClick={() => {
                            // One panel at a time: the description takes the list's place.
                            setListOpen(false);
                            select(t.id, explore.current!);
                          }}
                          className="min-h-9 px-1.5 text-[0.82rem] hover:text-[#F5FAFF] focus-visible:outline-2 focus-visible:outline-[#8BE0EC] aria-pressed:text-[#F5FAFF] aria-pressed:underline aria-pressed:decoration-[#8BE0EC] aria-pressed:underline-offset-4"
                        >
                          {t.name}
                        </button>
                      </li>
                    ))}
                </ul>
              </section>
            ))}
          </div>
        )}
      </div>
    </>
  );
}

/** Name and description only. Focus moves to the name for screen readers; Esc closes. */
function Description({
  item,
  onClose,
}: {
  item: { name: string; description: string | null };
  onClose: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus({ preventScroll: true }), []);
  return (
    <>
      <div className="flex items-start justify-between gap-2">
        <h2
          ref={heading}
          id="tech-detail-name"
          tabIndex={-1}
          className="pt-1.5 text-sm font-semibold tracking-[0.06em] text-[#F5FAFF] outline-none"
        >
          {item.name}
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label={`Close ${item.name}`}
          className="-mt-1 flex size-11 shrink-0 items-center justify-center rounded-full text-lg text-[#8BE0EC] hover:bg-white/10 hover:text-[#F5FAFF] focus-visible:outline-2 focus-visible:outline-[#8BE0EC]"
        >
          <span aria-hidden>×</span>
        </button>
      </div>
      {item.description && (
        <p className="-mt-1 pr-2 pb-0.5 text-[0.82rem] leading-relaxed">{item.description}</p>
      )}
    </>
  );
}
