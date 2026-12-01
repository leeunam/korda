import { AbsoluteFill, useCurrentFrame } from "remotion";
import { DataField } from "../components/DataField";
import { PixelCorners } from "../components/Pixel";
import { Words } from "../components/Words";
import { beats, enterP, mix } from "../motion";
import { theme } from "../theme";
import { sentenceStarts } from "../timeline";
import { scene, exitOf, Halo } from "./shared";

export function Cost({ lines }: { lines: string[] }) {
  const s = scene("cost");
  const frame = useCurrentFrame();
  const starts = sentenceStarts("cost");
  const out = exitOf("cost");
  return (
    <AbsoluteFill style={{ background: theme.color.bg }}>
      <DataField t0={s.start} dim={0.4} />
      <Halo />
      <AbsoluteFill style={{ justifyContent: "center", alignItems: "center", gap: 18, flexDirection: "column" }}>
        {lines.map((line, i) => {
          const next = starts[i + 1];
          const dimmed = next === undefined ? 1 : mix(1, 0.32, enterP(frame, next, 20));
          return (
            <div key={i} style={{ opacity: dimmed }}>
              <Words text={line} start={starts[i] ?? beats(i * 3)} exitAt={out} size={theme.size.heading} />
            </div>
          );
        })}
      </AbsoluteFill>
      <PixelCorners />
    </AbsoluteFill>
  );
}
