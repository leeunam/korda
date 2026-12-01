// The central metaphor: messy cells scattered over the frame snap into a clean table,
// then each column collapses into a pipeline node. Same seed in every scene for continuity.
import React from "react";
import { useCurrentFrame } from "remotion";
import { FPS, INOUT, STAGGER, enterP, mix, springAt } from "../motion";
import { theme } from "../theme";

export const COLS = 4;
const MESSY = [
  ["Order #", "deliv. date", "FREIGHT ($)", "Status "],
  ["1041 ", "03/01/26", "$1204,5", "DELIVERED"],
  ["ORD-1042 (dup)", "2026/3/1", "NULL", "delivered"],
  ["ord_1043", "Mar 2", "1.512,30", "partial?"],
  ["#1044", "N/A", "742.1", "OK"],
  ["1045", "03-03-2026", "#REF!", "cancel."],
  ["ORD1046", "∅", "1301.75 USD", "Delivered "],
  ["1047?", "3/4", "860", "late"],
];
const CLEAN = [
  ["order_id", "delivered_at", "freight_brl", "status"],
  ["ORD-1041", "2026-03-01", "1,204.50", "delivered"],
  ["ORD-1042", "2026-03-01", "980.00", "delivered"],
  ["ORD-1043", "2026-03-02", "1,512.30", "partial"],
  ["ORD-1044", "2026-03-02", "742.10", "delivered"],
  ["ORD-1045", "2026-03-03", "1,088.00", "cancelled"],
  ["ORD-1046", "2026-03-03", "1,301.75", "delivered"],
  ["ORD-1047", "2026-03-04", "860.40", "late"],
];
export const ROWS = CLEAN.length;
export const TABLE = { colW: 300, rowH: 62, x: (1920 - 300 * COLS) / 2, y: (1080 - 62 * ROWS) / 2 };
export const NODE = { w: 250, h: 120, y: 540 };

function rand(seed: number) {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

export const CELLS = CLEAN.flatMap((row, r) =>
  row.map((clean, c) => {
    const i = r * COLS + c;
    return {
      i, r, c, clean, messy: MESSY[r][c],
      cx: 160 + rand(i + 1) * 1600,
      cy: 150 + rand(i + 101) * 780,
      rot: (rand(i + 201) - 0.5) * 44,
      scale: 0.75 + rand(i + 301) * 0.5,
      phase: rand(i + 401) * Math.PI * 2,
      appearDelay: Math.floor(rand(i + 501) * 32) * 2,
    };
  }),
);

/** Clean-table center of a cell. */
export const orderPos = (c: number, r: number) => ({ x: TABLE.x + c * TABLE.colW + TABLE.colW / 2, y: TABLE.y + r * TABLE.rowH + TABLE.rowH / 2 });
/** The agents' sweep across the table (frames relative to `orderAt`): eased in and out. */
export const SWEEP = { start: -20, dur: 84, from: -260, to: 2180 };
export const sweepX = (f: number) => mix(SWEEP.from, SWEEP.to, INOUT(Math.min(1, Math.max(0, (f - SWEEP.start) / SWEEP.dur))));
const CROSS = Array.from({ length: COLS }, (_, c) => {
  const x = TABLE.x + c * TABLE.colW + TABLE.colW / 2;
  let f = SWEEP.start;
  while (sweepX(f) < x && f < SWEEP.start + SWEEP.dur) f++;
  return f;
});
/** Frames after `orderAt` when a cell snaps: when the sweep crosses its column, then down the rows. */
export const snapDelay = (c: number, r: number) => CROSS[c] + r * 2;

type Props = {
  t0: number; // absolute frame of the scene start, keeps the drift continuous across scenes
  appearAt?: number | null; // local frame when the cells pop in (null = already there)
  orderAt?: number | null; // local frame when the snap starts
  collapseAt?: number | null; // local frame when columns collapse into nodes
  dim?: number;
};

export function DataField({ t0, appearAt = null, orderAt = null, collapseAt = null, dim = 1 }: Props) {
  const frame = useCurrentFrame();
  const t = (frame + t0) / FPS;
  const lines = orderAt === null ? 0 : enterP(frame, orderAt + snapDelay(COLS - 1, ROWS - 1), 40) * (collapseAt === null ? 1 : 1 - enterP(frame, collapseAt, 20));
  return (
    <>
      {/* Table rules fade in once the snap completes. */}
      {Array.from({ length: ROWS + 1 }).map((_, r) => (
        <div key={r} style={{ position: "absolute", left: TABLE.x, top: TABLE.y + r * TABLE.rowH, width: TABLE.colW * COLS * lines, height: r === 1 ? 2 : 1, background: r === 1 ? theme.color.fg : theme.color.line, opacity: lines * dim }} />
      ))}
      {CELLS.map((cell) => {
        const pop = appearAt === null ? 1 : springAt(frame, appearAt + cell.appearDelay, "pop");
        const snap = orderAt === null ? 0 : springAt(frame, orderAt + snapDelay(cell.c, cell.r), "snappy");
        const col = collapseAt === null ? 0 : springAt(frame, collapseAt + cell.c * STAGGER * 2 + cell.r, "snappy");
                // Chaos: a slow, smooth float (no jitter).
        const dx = Math.sin(t * 0.35 + cell.phase) * 14;
        const dy = Math.cos(t * 0.3 + cell.phase) * 10;
        const dr = Math.sin(t * 0.25 + cell.phase) * 3;
        const o = orderPos(cell.c, cell.r);
        let x = mix(cell.cx + dx, o.x, snap);
        let y = mix(cell.cy + dy, o.y, snap);
        const rot = mix(cell.rot + dr, 0, snap);
        let s = mix(cell.scale, 1, snap) * mix(0.6, 1, pop);
        x = mix(x, o.x, col);
        y = mix(y, NODE.y, col);
        s *= mix(1, 0.4, col);
        const header = cell.r === 0;
        return (
          <div
            key={cell.i}
            style={{
              position: "absolute",
              left: x,
              top: y,
              transform: `translate(-50%, -50%) rotate(${rot}deg) scale(${s})`,
              opacity: Math.min(1, pop) * dim * (1 - col),
              width: TABLE.colW - 16,
              height: TABLE.rowH - 12,
              display: "flex",
              alignItems: "center",
              paddingLeft: 14,
              boxSizing: "border-box",
              border: `1px solid rgba(255,255,255,${0.22 * (1 - snap)})`,
              background: `rgba(12,12,13,${0.9 * (1 - snap)})`,
              whiteSpace: "nowrap",
            }}
          >
            <span style={{ position: "absolute", fontFamily: theme.font.pixel, fontSize: theme.size.cell - 2, color: theme.color.muted, opacity: 1 - snap }}>{cell.messy}</span>
            <span style={{ position: "absolute", fontFamily: theme.font.display, fontSize: theme.size.cell + 6, fontWeight: header ? 600 : 400, color: header ? theme.color.fg : theme.color.muted, opacity: snap }}>{cell.clean}</span>
          </div>
        );
      })}
    </>
  );
}
