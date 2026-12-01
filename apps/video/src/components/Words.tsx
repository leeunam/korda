import React from "react";
import { useCurrentFrame } from "remotion";
import { DUR, STAGGER, enterP, exitP } from "../motion";
import { theme } from "../theme";

type Props = {
  text: string;
  start?: number; // frame of the first word
  exitAt?: number; // frame the line starts leaving
  stagger?: number;
  size?: number;
  font?: "display" | "pixel";
  color?: string;
  style?: React.CSSProperties;
};

/** Word-by-word mask reveal: each word rises out of its own clip box. */
export function Words({ text, start = 0, exitAt = Infinity, stagger = STAGGER, size = theme.size.title, font = "display", color = theme.color.fg, style }: Props) {
  const frame = useCurrentFrame();
  const words = text.split(" ");
  return (
    <div
      style={{
        fontFamily: theme.font[font],
        fontSize: size,
        lineHeight: 1.08,
        letterSpacing: font === "display" ? theme.tracking.display : theme.tracking.pixel,
        color,
        display: "flex",
        flexWrap: "wrap",
        justifyContent: "center",
        columnGap: size * 0.26,
        ...style,
      }}
    >
      {words.map((w, i) => {
        const p = enterP(frame, start + i * stagger, DUR.enter);
        const q = exitP(frame, exitAt + i * Math.round(stagger / 2));
        const y = (1 - p) * 105 - (1 - q) * 105;
        return (
          <span key={i} style={{ display: "inline-block", overflow: "hidden", paddingBottom: size * 0.12, marginBottom: -size * 0.12 }}>
            <span style={{ display: "inline-block", transform: `translateY(${y}%)` }}>{w}</span>
          </span>
        );
      })}
    </div>
  );
}
