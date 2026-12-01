import { AbsoluteFill, OffthreadVideo, staticFile, useCurrentFrame } from "remotion";
import { PixelLabel } from "../components/Pixel";
import { Words } from "../components/Words";
import { exitP, mix, springAt } from "../motion";
import { productFrame as F, theme } from "../theme";
import { exitOf } from "./shared";

/** The team's own screen recording of the promoted tables in BigQuery (sped up, cropped to the console). */
export function Deliver({ title, video, label }: { title: string; video: string; label: string }) {
  const frame = useCurrentFrame();
  const out = exitOf("deliver");
  const enter = Math.min(1, springAt(frame, 6, "soft"));
  const q = exitP(frame, out);
  return (
    <AbsoluteFill style={{ background: theme.color.bg }}>
      <div style={{ position: "absolute", left: F.x, top: F.y - 132, width: F.w }}>
        <PixelLabel delay={4} exitAt={out}>{label}</PixelLabel>
        <Words text={title} start={10} exitAt={out} size={theme.size.heading} style={{ justifyContent: "flex-start", marginTop: 14 }} />
      </div>
      <div style={{ position: "absolute", left: F.x, top: F.y, width: F.w, height: F.h, borderRadius: theme.radius.frame, overflow: "hidden", border: `1px solid ${theme.color.line}`, background: "#161618", opacity: enter * q, transform: `translateY(${(1 - enter) * 40}px) scale(${mix(0.95, 1, enter)})` }}>
        <OffthreadVideo src={staticFile(video)} muted playbackRate={1.6} startFrom={12} style={{ position: "absolute", width: "112%", left: "-2%", top: "-9%" }} />
      </div>
    </AbsoluteFill>
  );
}
