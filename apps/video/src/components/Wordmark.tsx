import { Img, staticFile, useCurrentFrame } from "remotion";
import { enterP, exitP, mix, springAt } from "../motion";

/** Korda wordmark revealed by a left-to-right mask with a 0.95→1 settle. */
export function Wordmark({ width, delay = 0, exitAt = Infinity }: { width: number; delay?: number; exitAt?: number }) {
  const frame = useCurrentFrame();
  const mask = enterP(frame, delay, 34);
  const s = springAt(frame, delay, "soft");
  const out = exitP(frame, exitAt);
  return (
    <Img
      src={staticFile("korda-wordmark-white.svg")}
      style={{
        width,
        display: "block",
        clipPath: `inset(0 ${(1 - mask) * 100}% 0 0)`,
        transform: `scale(${mix(0.95, 1, Math.min(1, s))}) translateY(${(1 - out) * -20}px)`,
        opacity: out,
      }}
    />
  );
}
