import React from "react";
import { useCurrentFrame } from "remotion";
import { CURSOR } from "../scene";
import { STAGGER, enterP, exitP } from "../motion";
import { theme } from "../theme";

/** The landing's pixel cursor (the "agent"). */
export function PixelCursor({ size = 28, style }: { size?: number; style?: React.CSSProperties }) {
  return (
    <svg viewBox="0 0 16 11" width={size} height={(size * 11) / 16} style={{ display: "block", overflow: "visible", ...style }} shapeRendering="crispEdges">
      {CURSOR.flatMap((row, y) =>
        [...row].map((c, x) => (c === "." ? null : <rect key={`${x}-${y}`} x={x} y={y} width={1.04} height={1.04} fill={c === "k" ? "#050506" : "#fff"} />)),
      )}
    </svg>
  );
}

/** Corner brackets were removed from the design; kept as a no-op so scenes don't change. */
export function PixelCorners(_props: { delay?: number; exitAt?: number }) {
  return null;
}

/** Small uppercase pixel label, e.g. "01 / DISCOVERY". */
export function PixelLabel({ children, delay = 0, exitAt = Infinity, style }: { children: React.ReactNode; delay?: number; exitAt?: number; style?: React.CSSProperties }) {
  const frame = useCurrentFrame();
  const p = enterP(frame, delay, 30) * exitP(frame, exitAt);
  // Letter-by-letter reveal for the pixel font.
  const text = String(children);
  const shown = Math.round(text.length * enterP(frame, delay, 24));
  return (
    <div style={{ fontFamily: theme.font.pixel, fontSize: theme.size.label, letterSpacing: theme.tracking.pixel, color: theme.color.muted, textTransform: "uppercase", opacity: p, ...style }}>
      {text.slice(0, shown)}
      <span style={{ opacity: shown < text.length ? 1 : 0 }}>█</span>
    </div>
  );
}
