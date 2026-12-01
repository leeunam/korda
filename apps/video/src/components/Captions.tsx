// English captions from the ElevenLabs character alignment, at most 8 words per line.
import { AbsoluteFill, useCurrentFrame } from "remotion";
import { FPS, enterP } from "../motion";
import { theme } from "../theme";
import { ALIGN, TIMELINE } from "../timeline";

type Line = { text: string; from: number; to: number };
const MAX_WORDS = 8;

function lines(id: string, voStart: number): Line[] {
  const a = ALIGN[id];
  const words: { w: string; s: number; e: number }[] = [];
  let cur = "";
  let s = 0;
  a.characters.forEach((ch, i) => {
    if (ch === " ") {
      if (cur) words.push({ w: cur, s, e: a.character_end_times_seconds[i - 1] });
      cur = "";
      return;
    }
    if (!cur) s = a.character_start_times_seconds[i];
    cur += ch;
  });
  if (cur) words.push({ w: cur, s, e: a.character_end_times_seconds.at(-1)! });
  const out: Line[] = [];
  let g: typeof words = [];
  const flush = () => {
    if (g.length) out.push({ text: g.map((x) => x.w).join(" "), from: voStart + Math.round(g[0].s * FPS), to: voStart + Math.round(g.at(-1)!.e * FPS) });
    g = [];
  };
  for (const w of words) {
    g.push(w);
    if (/[.!?]$/.test(w.w) || (/[,:]$/.test(w.w) && g.length >= 3) || g.length >= MAX_WORDS) flush();
  }
  flush();
  return out;
}

const ALL: Line[] = TIMELINE.filter((s) => s.captions).flatMap((s) => lines(s.id, s.voStart));

export function Captions() {
  const frame = useCurrentFrame();
  const idx = ALL.findIndex((l, i) => frame >= l.from - 4 && frame < Math.min(l.to + 18, ALL[i + 1]?.from ?? Infinity));
  if (idx < 0) return null;
  const l = ALL[idx];
  const p = enterP(frame, l.from - 4, 14);
  return (
    <AbsoluteFill style={{ justifyContent: "flex-end", alignItems: "center", paddingBottom: theme.space.safe, pointerEvents: "none" }}>
      <div
        style={{
          fontFamily: theme.font.display,
          fontSize: theme.size.caption,
          color: theme.color.fg,
          background: theme.color.scrim,
          padding: "8px 20px",
          borderRadius: 8,
          opacity: p,
          transform: `translateY(${(1 - p) * 10}px)`,
        }}
      >
        {l.text}
      </div>
    </AbsoluteFill>
  );
}
