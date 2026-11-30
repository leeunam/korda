// Ported from apps/web/src/components/landing/HandScene.tsx — keep in sync.
export const VIEW_W = 1440;
export const TIP = { x: VIEW_W / 2, y: 318 };
export const VIEW = { x: TIP.x - 816, y: 95, w: 1632, h: 455 };
const GAP = 22;

export const CURSOR = [
  "....kkkkkkkkkkk.",
  "...kwwwwwwwwwwwk",
  "...kwwwwwwwwwwwk",
  "kkkwwwwwkkkkkkk.",
  "kwwwwwwwwwwk....",
  "kwwwwwwwkkkk....",
  "kwwwwwwwwwwk....",
  "kwwwwwwwkkk.....",
  "kwwwwwwwwwk.....",
  ".kwwwwwwwk......",
  "..kkkkkkk.......",
];
const CURSOR_SCALE = 1.35;

export const ARM = { src: "landing-arm.webp", w: 1064, h: 576, tipX: 67, tipY: 270 };
export const ARM_WIDTH = 780;
export const ARM_SCALE = ARM_WIDTH / ARM.w;
export const ARM_X = TIP.x + GAP - ARM.tipX * ARM_SCALE;

function mulberry32(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Agent = {
  x: number; y: number; angle: number; scale: number; fromX: number; fromY: number;
  delay: number; duration: number; driftPhase: number; driftSpeed: number;
};

const DRIFT_X = 1.6;
const DRIFT_Y = 2.4;
const START_X = 60;
const END_X = TIP.x - GAP;
const FLOCK_SIZE = 42;
const minDist = (u: number) => 27 + 34 * u;
const FIRST_ARRIVAL = 0.9;
const ARRIVAL_SPREAD = 1.0;

function buildFlock(): Agent[] {
  const rand = mulberry32(11);
  const length = END_X - START_X;
  const halfHeight = (u: number) => 12 + 0.3 * length * Math.pow(u, 0.7);
  const spots = [{ x: END_X, y: TIP.y }];
  for (let tries = 0; spots.length < FLOCK_SIZE && tries < 8000; tries++) {
    const u = 0.04 + 0.96 * Math.pow(rand(), 2.2);
    const x = END_X - u * length;
    const y = TIP.y + (rand() * 2 - 1) * halfHeight(u);
    if (spots.every((p) => Math.hypot(p.x - x, p.y - y) >= minDist(u))) spots.push({ x, y });
  }
  const fromTip = spots.map((p) => Math.hypot(TIP.x - p.x, TIP.y - p.y));
  const maxFromTip = Math.max(...fromTip);
  return spots.map(({ x, y }, i) => {
    const scale = 0.85 + rand() * 0.3;
    const fromX = x - (70 + rand() * 150);
    const fromY = y + (rand() * 2 - 1) * 18;
    const duration = (0.45 + Math.hypot(x - fromX, y - fromY) / 500) * scale;
    const arrival = FIRST_ARRIVAL + ARRIVAL_SPREAD * (fromTip[i] / maxFromTip);
    return {
      x, y,
      angle: ((Math.atan2(TIP.y - y, TIP.x - x) * 180) / Math.PI) * 0.6,
      scale, fromX, fromY,
      delay: Math.max(0, arrival - duration),
      duration,
      driftPhase: rand() * Math.PI * 2,
      driftSpeed: 0.35 + rand() * 0.3,
    };
  });
}

export const AGENTS = buildFlock();
const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);

export function frameFor(agent: Agent, time: number) {
  const p = Math.min(1, Math.max(0, (time - agent.delay) / agent.duration));
  const k = easeOutCubic(p);
  const w = time * agent.driftSpeed + agent.driftPhase;
  const dx = Math.sin(w) * DRIFT_X * k;
  const dy = Math.sin(w * 0.8 + agent.driftPhase * 1.7) * DRIFT_Y * k;
  const x = agent.fromX + (agent.x - agent.fromX) * k + dx;
  const y = agent.fromY + (agent.y - agent.fromY) * k + dy;
  const s = CURSOR_SCALE * agent.scale;
  const transform = `translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${agent.angle.toFixed(2)}) scale(${s.toFixed(3)}) translate(-16 -1.5)`;
  return { transform, opacity: Math.min(1, p * 4) };
}
