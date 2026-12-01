// A real MVP screen inside the shared product frame, with a spring-eased camera moving over
// full-page screenshots (CSS px at 1440 wide, captured at 2x).
import React from "react";
import { AbsoluteFill, Img, staticFile, useCurrentFrame } from "remotion";
import { DUR, INOUT, STAGGER, beats, enterP, exitP, mix, rise, springAt } from "../motion";
import { productFrame as F, theme } from "../theme";
import { PixelCorners, PixelLabel } from "./Pixel";
import { Words } from "./Words";

export type Cam = { at: number; cx: number; cy: number; w: number }; // `at` in beats
export type Shot = { src: string; at: number; width?: number; cam: Cam[] }; // `at` in beats

function camera(frame: number, cams: Cam[]) {
  let { cx, cy, w } = cams[0];
  for (const k of cams.slice(1)) {
    const p = enterP(frame, beats(k.at), DUR.camera);
    const e = INOUT(p) * 0.35 + p * 0.65; // smooth start, expo settle
    cx = mix(cx, k.cx, e);
    cy = mix(cy, k.cy, e);
    w = mix(w, k.w, e);
  }
  return { cx, cy, w };
}

type Props = {
  step: string; // pixel label, e.g. "01 / Discovery"
  title: string; // max 8 words
  shots: Shot[];
  exitAt: number;
  children?: React.ReactNode; // overlays inside the frame
};

export function ProductScene({ step, title, shots, exitAt, children }: Props) {
  const frame = useCurrentFrame();
  const enter = springAt(frame, 6, "soft");
  const out = exitP(frame, exitAt);
  return (
    <AbsoluteFill style={{ background: theme.color.bg }}>
      <PixelCorners delay={4} exitAt={exitAt} />
      <div style={{ position: "absolute", left: F.x, top: F.y - 132, width: F.w }}>
        <PixelLabel delay={4} exitAt={exitAt}>{step}</PixelLabel>
        <Words text={title} start={10} exitAt={exitAt} size={theme.size.heading} style={{ justifyContent: "flex-start", marginTop: 14 }} />
      </div>
      <div
        style={{
          position: "absolute",
          left: F.x,
          top: F.y,
          width: F.w,
          height: F.h,
          borderRadius: theme.radius.frame,
          overflow: "hidden",
          border: `1px solid ${theme.color.line}`,
          background: "#161618",
          opacity: Math.min(1, enter) * out,
          transform: `translateY(${(1 - enter) * 40 + (1 - out) * -24}px) scale(${mix(0.95, 1, Math.min(1, enter))})`,
          boxShadow: "0 40px 140px rgba(255,255,255,0.06)",
        }}
      >
        {shots.map((shot, i) => {
          const next = shots[i + 1];
          const vis = enterP(frame, beats(shot.at) - (i === 0 ? 999 : 0), DUR.swap) * (next ? 1 - enterP(frame, beats(next.at) + DUR.swap, 1) : 1);
          if (vis <= 0) return null;
          const { cx, cy, w } = camera(frame, shot.cam);
          const s = F.w / w;
          const h = w * (F.h / F.w);
          return (
            <Img
              key={shot.src}
              src={staticFile(shot.src)}
              style={{
                position: "absolute",
                left: 0,
                top: 0,
                width: (shot.width ?? 1440) * s,
                transformOrigin: "0 0",
                transform: `translate(${-(cx - w / 2) * s}px, ${-(cy - h / 2) * s}px)`,
                opacity: vis,
              }}
            />
          );
        })}
        {children}
      </div>
      <div style={{ position: "absolute", left: F.x, top: F.y + F.h + 18, fontFamily: theme.font.pixel, fontSize: 16, letterSpacing: theme.tracking.pixel, color: theme.color.faint, ...rise(frame, 10 + STAGGER * 3, { exitAt }) }}>
        REAL /RUN SESSION · DETERMINISTIC EXECUTOR · SYNTHETIC DATA
      </div>
    </AbsoluteFill>
  );
}
