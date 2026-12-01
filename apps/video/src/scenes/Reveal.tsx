import { CameraMotionBlur } from "@remotion/motion-blur";
import { AbsoluteFill, useCurrentFrame } from "remotion";
import { DataField, sweepX } from "../components/DataField";
import { PixelCorners, PixelCursor } from "../components/Pixel";
import { Wordmark } from "../components/Wordmark";
import { Words } from "../components/Words";
import { beats, enterP, mix, springAt } from "../motion";
import { theme } from "../theme";
import { scene, exitOf } from "./shared";

// Leader first, then pairs trailing above and below.
const FORMATION: [number, number][] = [[0, 0], [-70, -90], [-70, 90], [-140, -180], [-140, 180], [-210, -270], [-210, 270]];

export function Reveal({ title, tagline }: { title: string; tagline: string }) {
  const s = scene("reveal");
  const frame = useCurrentFrame();
  const orderAt = beats(1);
  const logoAt = s.voStart - s.start; // "Meet Korda" lands with the wordmark
  const settle = springAt(frame, logoAt - 10, "soft");
  return (
    <AbsoluteFill style={{ background: theme.color.bg }}>
      <AbsoluteFill style={{ transform: `translateY(${settle * 170}px) scale(${mix(1, 0.62, settle)})`, opacity: mix(1, 0.5, settle) }}>
        <DataField t0={s.start} orderAt={orderAt} />
        {/* A V formation of agents sweeps across; each column snaps as it passes. */}
        <CameraMotionBlur shutterAngle={180} samples={6}>
          <AbsoluteFill>
            {FORMATION.map(([dx, dy], i) => (
              <div key={i} style={{ position: "absolute", left: sweepX(frame - orderAt) + dx, top: 540 + dy - 12 }}>
                <PixelCursor size={34} />
              </div>
            ))}
          </AbsoluteFill>
        </CameraMotionBlur>
      </AbsoluteFill>
      <AbsoluteFill style={{ justifyContent: "center", alignItems: "center", flexDirection: "column", gap: 40, transform: "translateY(-150px)" }}>
        <div aria-label={title}>
          <Wordmark width={620} delay={logoAt} exitAt={exitOf("reveal")} />
        </div>
        <Words text={tagline} start={logoAt + beats(2)} exitAt={exitOf("reveal")} size={theme.size.heading} font="display" color={theme.color.muted} />
      </AbsoluteFill>
      <PixelCorners />
    </AbsoluteFill>
  );
}
