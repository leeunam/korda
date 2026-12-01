import { AbsoluteFill, useCurrentFrame } from "remotion";
import { COLS, DataField, NODE, TABLE } from "../components/DataField";
import { PixelCorners, PixelCursor, PixelLabel } from "../components/Pixel";
import { Words } from "../components/Words";
import { ENTER, FPS, STAGGER, beats, enterP, exitP, mix, springAt } from "../motion";
import { theme } from "../theme";
import { scene, exitOf } from "./shared";

export function Service({ title, nodes, note }: { title: string; nodes: string[]; note: string }) {
  const s = scene("service");
  const frame = useCurrentFrame();
  const back = springAt(frame, 0, "soft");
  const collapseAt = beats(1.5);
  const out = exitOf("service");
  const t = frame / FPS;
  return (
    <AbsoluteFill style={{ background: theme.color.bg }}>
      <AbsoluteFill style={{ transform: `translateY(${(1 - back) * 170}px) scale(${mix(0.62, 1, back)})`, opacity: mix(0.5, 1, back) }}>
        <DataField t0={s.start} orderAt={-9999} collapseAt={collapseAt} />
      </AbsoluteFill>
      {/* Pipeline: each table column becomes a node. */}
      {nodes.map((n, c) => {
        const p = springAt(frame, collapseAt + 10 + c * STAGGER * 2, "pop");
        const cx = TABLE.x + c * TABLE.colW + TABLE.colW / 2;
        const q = exitP(frame, out + c * STAGGER);
        return (
          <div key={n} style={{ position: "absolute", left: cx - NODE.w / 2, top: NODE.y - NODE.h / 2, width: NODE.w, height: NODE.h, border: `1px solid ${theme.color.fg}`, borderRadius: 14, display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "center", gap: 8, opacity: Math.min(1, p) * q, transform: `scale(${mix(0.8, 1, Math.min(1, p))})`, background: theme.color.surface }}>
            <div style={{ fontFamily: theme.font.pixel, fontSize: 16, letterSpacing: theme.tracking.pixel, color: theme.color.faint }}>0{c + 1} · AGENT</div>
            <div style={{ fontFamily: theme.font.display, fontSize: 40 }}>{n}</div>
          </div>
        );
      })}
      {/* Connectors draw left to right. */}
      {[0, 1, 2].map((c) => {
        const p = enterP(frame, collapseAt + 24 + c * STAGGER * 2, 30) * exitP(frame, out);
        const x0 = TABLE.x + c * TABLE.colW + TABLE.colW / 2 + NODE.w / 2;
        return <div key={c} style={{ position: "absolute", left: x0, top: NODE.y, width: (TABLE.colW - NODE.w) * p, height: 2, background: theme.color.fg }} />;
      })}
      <div style={{ position: "absolute", top: 200, width: "100%" }}>
        <Words text={title} start={beats(0.5)} exitAt={out} size={theme.size.heading} />
      </div>
      <AbsoluteFill style={{ justifyContent: "flex-end", alignItems: "center", paddingBottom: 220 }}>
        <PixelLabel delay={collapseAt + 40} exitAt={out}>{note}</PixelLabel>
      </AbsoluteFill>
      <PixelCorners />
    </AbsoluteFill>
  );
}
