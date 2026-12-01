import { AbsoluteFill, useCurrentFrame } from "remotion";
import { DataField } from "../components/DataField";
import { PixelCorners, PixelLabel } from "../components/Pixel";
import { Wordmark } from "../components/Wordmark";
import { Words } from "../components/Words";
import { beats, enterP, exitP, mix, springAt } from "../motion";
import { theme } from "../theme";
import { scene } from "./shared";

export function Close({ tagline, credits }: { tagline: string; credits: string }) {
  const s = scene("close");
  const frame = useCurrentFrame();
  const recede = springAt(frame, 0, "soft");
  const fadeOut = exitP(frame, s.frames - beats(1.5), beats(1.5));
  return (
    <AbsoluteFill style={{ background: theme.color.bg, opacity: fadeOut }}>
      <AbsoluteFill style={{ transform: `scale(${mix(1, 0.82, recede)})`, opacity: mix(0.5, 0.16, recede) }}>
        <DataField t0={s.start} orderAt={-9999} />
      </AbsoluteFill>
      <AbsoluteFill style={{ background: "radial-gradient(ellipse 45% 40% at 50% 50%, rgba(0,0,0,0.95), rgba(0,0,0,0) 100%)" }} />
      <AbsoluteFill style={{ justifyContent: "center", alignItems: "center", flexDirection: "column", gap: 44 }}>
        <Wordmark width={720} delay={s.voStart - s.start - 6} />
        <div style={{ opacity: enterP(frame, beats(2), 30) }}>
          <Words text={tagline} start={beats(2)} size={theme.size.heading} color={theme.color.muted} />
        </div>
        <PixelLabel delay={beats(4)}>{credits}</PixelLabel>
      </AbsoluteFill>
      <PixelCorners />
    </AbsoluteFill>
  );
}
