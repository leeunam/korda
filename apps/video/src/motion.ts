// Motion tokens. No linear motion: every curve is an ease or a spring.
import { Easing, interpolate, spring } from "remotion";

export const FPS = 60;
export const BPM = 120;
export const BEAT = Math.round((60 / BPM) * FPS); // 30 frames
export const beats = (n: number) => Math.round(n * BEAT);

export const ENTER = Easing.bezier(0.16, 1, 0.3, 1); // ease-out expo
export const EXIT = Easing.bezier(0.7, 0, 0.84, 0); // ease-in
export const INOUT = Easing.bezier(0.65, 0, 0.35, 1);

export const DUR = { enter: 42, exit: 20, swap: 14, camera: 54, transition: 16 } as const;
export const STAGGER = 4; // frames between items of a group

export const springConfig = {
  snappy: { damping: 18, mass: 0.6, stiffness: 190 },
  soft: { damping: 24, mass: 1, stiffness: 110 },
  pop: { damping: 12, mass: 0.7, stiffness: 170 },
} as const;

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

/** 0→1 with the enter curve, starting at `delay`. */
export const enterP = (frame: number, delay = 0, dur: number = DUR.enter) =>
  interpolate(frame, [delay, delay + dur], [0, 1], { ...clamp, easing: ENTER });

/** 1→0 with the exit curve, starting at `at` (Infinity = never exits). */
export const exitP = (frame: number, at = Infinity, dur: number = DUR.exit) =>
  at === Infinity ? 1 : interpolate(frame, [at, at + dur], [1, 0], { ...clamp, easing: EXIT });

export const springAt = (frame: number, delay: number, config: keyof typeof springConfig = "snappy") =>
  spring({ frame: frame - delay, fps: FPS, config: springConfig[config] });

export const mix = (a: number, b: number, p: number) => a + (b - a) * p;

type RiseOpts = { dist?: number; axis?: "x" | "y"; scale?: boolean; exitAt?: number; dur?: number };
/** Short slide + opacity (+ optional 0.95→1 scale); exits with the ease-in curve. */
export function rise(frame: number, delay = 0, o: RiseOpts = {}) {
  const { dist = 30, axis = "y", scale = false, exitAt = Infinity, dur } = o;
  const p = enterP(frame, delay, dur);
  const q = exitP(frame, exitAt);
  const shift = (1 - p) * dist - (1 - q) * dist * 0.6;
  const s = scale ? mix(0.95, 1, p) : 1;
  return {
    opacity: p * q,
    transform: `translate${axis.toUpperCase()}(${shift}px) scale(${s})`,
  } as const;
}
