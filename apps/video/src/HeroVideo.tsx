import { AbsoluteFill, Easing, Img, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { loadFont } from "@remotion/google-fonts/SourceSerif4";
import { AGENTS, ARM, ARM_SCALE, ARM_WIDTH, ARM_X, CURSOR, TIP, VIEW, frameFor } from "./scene";
import { PixelText } from "./PixelText";

export const FPS = 30;
export const DURATION_S = 8;

const { fontFamily, waitUntilDone } = loadFont("normal", { weights: ["400"], subsets: ["latin"] });
const fontReady = waitUntilDone();

// Site easing: cubic-bezier(0.16, 1, 0.3, 1)
const OUT = Easing.bezier(0.16, 1, 0.3, 1);
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

// Timeline (seconds)
const CARD_IN = 0.2; // opening logo card rises in
const CARD_OUT = 2.0; // logo card blurs out
const HERO_START = 2.5; // hero animation starts (its own clock begins here)

/** The site's `rise-in`: 12px up, blur 6px → 0, 900ms. */
function riseIn(t: number, delay: number, dist = 12) {
  const p = interpolate(t, [delay, delay + 0.9], [0, 1], { ...clamp, easing: OUT });
  return { opacity: p, transform: `translateY(${(1 - p) * dist}px)`, filter: `blur(${(1 - p) * 6}px)` };
}

export function Scene({ t, width }: { t: number; width: number }) {
  // Arm: slides 140px from the right over 2.8s, then "breathes" 4px on a 7s loop.
  const armP = interpolate(t, [0, 2.8], [0, 1], { ...clamp, easing: OUT });
  const floatT = Math.max(0, t - 2.8);
  const floatY = -4 * (1 - Math.cos((2 * Math.PI * floatT) / 7)) / 2;
  const height = (width * VIEW.h) / VIEW.w;
  return (
    <svg viewBox={`${VIEW.x} ${VIEW.y} ${VIEW.w} ${VIEW.h}`} preserveAspectRatio="xMidYMid slice" style={{ width, height, display: "block" }}>
      <defs>
        <g id="agent-cursor" shapeRendering="crispEdges">
          {CURSOR.flatMap((row, y) =>
            [...row].map((c, x) => (c === "." ? null : <rect key={`${x}-${y}`} x={x} y={y} width={1.04} height={1.04} fill={c === "k" ? "#050506" : "#fff"} />)),
          )}
        </g>
        <linearGradient id="arm-fade-gradient" gradientUnits="userSpaceOnUse" x1={TIP.x + 250} y1={0} x2={ARM_X + ARM_WIDTH} y2={0}>
          <stop offset="0" stopColor="#fff" />
          <stop offset="0.55" stopColor="#fff" stopOpacity="0.42" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <mask id="arm-fade" maskUnits="userSpaceOnUse" x={VIEW.x} y={VIEW.y} width={VIEW.w} height={VIEW.h}>
          <rect x={VIEW.x} y={VIEW.y} width={VIEW.w} height={VIEW.h} fill="url(#arm-fade-gradient)" />
        </mask>
      </defs>
      <g style={{ mixBlendMode: "lighten" }} opacity={armP} transform={`translate(${(1 - armP) * 140} ${floatY})`}>
        <image mask="url(#arm-fade)" href={staticFile(ARM.src)} x={ARM_X} y={TIP.y - ARM.tipY * ARM_SCALE} width={ARM_WIDTH} height={ARM.h * ARM_SCALE} />
      </g>
      {AGENTS.map((agent, i) => {
        const f = frameFor(agent, t);
        return <use key={i} href="#agent-cursor" transform={f.transform} opacity={f.opacity} />;
      })}
    </svg>
  );
}

export const HeroVideo = () => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const t = frame / FPS;
  const vertical = height > width;

  const titleSize = vertical ? 92 : 96;
  const h = t - HERO_START; // hero-local time (negative before it starts)
  // Slow camera push-in across the whole hero.
  const push = interpolate(h, [0, DURATION_S - HERO_START], [1, 1.07], clamp);
  const cardOut = interpolate(t, [CARD_OUT, CARD_OUT + 0.6], [0, 1], { ...clamp, easing: Easing.in(Easing.cubic) });
  // Vertical: the scene is cropped to the middle of the flock/finger meeting point.
  const sceneWidth = vertical ? width * 2.1 : width;

  return (
    <AbsoluteFill style={{ background: "#000", color: "#fff", overflow: "hidden" }}>
      <AbsoluteFill
        style={{
          justifyContent: "center",
          alignItems: "center",
          transform: `scale(${push})`,
        }}
      >
        <h1 style={{ fontFamily, fontWeight: 400, fontSize: titleSize, lineHeight: 1.06, letterSpacing: "-0.02em", textAlign: "center", margin: 0 }}>
          <span style={{ display: "block", ...riseIn(h, 0.2) }}>Human judgment,</span>
          <span style={{ display: "block", ...riseIn(h, 0.34) }}>
            <PixelText text="agent hands." fontFamily={fontFamily} fontSize={titleSize} ready={fontReady} />
          </span>
        </h1>
        <div style={{ marginTop: vertical ? 80 : 24, width: sceneWidth, display: "flex", justifyContent: "center" }}>
          <Scene t={h} width={sceneWidth} />
        </div>
      </AbsoluteFill>

      {/* Opening logo card */}
      <AbsoluteFill
        style={{ justifyContent: "center", alignItems: "center", opacity: 1 - cardOut, filter: `blur(${cardOut * 10}px)` }}
      >
        {/* Block stays centered on screen; logo and tagline share its left edge. */}
        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 36 }}>
        <Img src={staticFile("korda-wordmark-white.svg")} style={{ width: vertical ? 420 : 460, ...riseIn(t, CARD_IN, 20) }} />
        <div style={{ fontFamily: "ui-monospace, Menlo, monospace", fontSize: vertical ? 30 : 28, letterSpacing: "0.04em", textTransform: "uppercase", color: "#c6c6ca", ...riseIn(t, CARD_IN + 0.25) }}>
          A data consultancy powered by AI
        </div>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
