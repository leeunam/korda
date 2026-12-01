import { useCurrentFrame } from "remotion";
import { ProductScene, Shot } from "../components/ProductScene";
import { STAGGER, beats, enterP, exitP, rise, springAt } from "../motion";
import { theme } from "../theme";
import { exitOf } from "./shared";

export function Ship({ step, title, kpis }: { step: string; title: string; kpis: { label: string; value: number; prefix?: string; suffix?: string; decimals: number }[] }) {
  const frame = useCurrentFrame();
  const shots: Shot[] = [
    { src: "run/run-023-build-aguardando_aprovacao_entrega.png", at: 0, cam: [{ at: 0, cx: 900, cy: 450, w: 1100 }] },
    { src: "run/run-024-ready.png", at: 1.5, cam: [{ at: 1.5, cx: 900, cy: 450, w: 1100 }] },
    { src: "run/run-025-ship-promovida.png", at: 3, cam: [{ at: 3, cx: 900, cy: 450, w: 1100 }, { at: 4, cx: 720, cy: 450, w: 1440 }] },
    { src: "run/run-026-done.png", at: 4.5, cam: [{ at: 4.5, cx: 720, cy: 450, w: 1440 }] },
  ];
  const showAt = beats(5.5);
  const hideAt = beats(9.5);
  return (
    <ProductScene step={step} title={title} shots={shots} exitAt={exitOf("ship")}>
      <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 230, background: "linear-gradient(to top, rgba(0,0,0,0.95), rgba(0,0,0,0.75))", display: "flex", justifyContent: "space-around", alignItems: "center", opacity: enterP(frame, showAt, 24) * exitP(frame, hideAt) }}>
        {kpis.map((k, i) => {
          const p = springAt(frame, showAt + i * STAGGER * 2, "soft");
          const v = k.value * Math.min(1, p);
          return (
            <div key={k.label} style={{ textAlign: "center", ...rise(frame, showAt + i * STAGGER * 2, { exitAt: hideAt }) }}>
              <div style={{ fontFamily: theme.font.pixel, fontSize: 18, letterSpacing: theme.tracking.pixel, color: theme.color.muted }}>{k.label}</div>
              <div style={{ fontFamily: theme.font.display, fontSize: 84, marginTop: 6, fontVariantNumeric: "tabular-nums" }}>
                {k.prefix}{v.toFixed(k.decimals)}{k.suffix}
              </div>
            </div>
          );
        })}
      </div>
    </ProductScene>
  );
}
