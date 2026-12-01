// Helpers shared by the scene components.
import React from "react";
import { AbsoluteFill, useCurrentFrame } from "remotion";
import { DUR, exitP, mix, springAt } from "../motion";
import { theme } from "../theme";
import { TIMELINE } from "../timeline";

export const scene = (id: string) => TIMELINE.find((s) => s.id === id)!;
/** Local frame where a scene's elements start leaving. */
export const exitOf = (id: string) => scene(id).frames - DUR.exit;

export const Center = ({ children, y = 0 }: { children: React.ReactNode; y?: number }) => (
  <AbsoluteFill style={{ justifyContent: "center", alignItems: "center", transform: `translateY(${y}px)` }}>{children}</AbsoluteFill>
);

/** Soft black halo so text stays readable over the data field. */
export const Halo = ({ o = 1 }: { o?: number }) => (
  <AbsoluteFill style={{ background: "radial-gradient(ellipse 50% 32% at 50% 50%, rgba(0,0,0,0.92), rgba(0,0,0,0) 100%)", opacity: o }} />
);

/** Default full-width camera on a 1440x900 capture. */
export const WIDE = { cx: 720, cy: 450, w: 1440 };

/** Heights (CSS px) of the build captures 06-build-00..07. */
export const BUILD_H = [2561, 2561, 2857, 2857, 2857, 2857, 2962, 3305];

/** Pixel outline that pops around a UI element (coordinates inside the product frame). */
export function Highlight({ x, y, w, h, at, until }: { x: number; y: number; w: number; h: number; at: number; until: number }) {
  const frame = useCurrentFrame();
  const p = springAt(frame, at, "pop");
  const out = exitP(frame, until, 12);
  return (
    <div style={{ position: "absolute", left: x - 8, top: y - 8, width: w + 16, height: h + 16, border: `3px solid ${theme.color.fg}`, borderRadius: 10, opacity: Math.min(1, p) * out, transform: `scale(${mix(1.15, 1, Math.min(1, p))})`, boxShadow: "0 0 0 6px rgba(255,255,255,0.12)" }} />
  );
}
