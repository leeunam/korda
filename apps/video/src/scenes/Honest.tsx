import { AbsoluteFill } from "remotion";
import { PixelCorners, PixelLabel } from "../components/Pixel";
import { Words } from "../components/Words";
import { DUR, beats } from "../motion";
import { theme } from "../theme";
import { scene } from "./shared";

export function Honest({ title, note }: { title: string; note: string }) {
  const out = scene("honest").frames - DUR.exit;
  return (
    <AbsoluteFill style={{ background: theme.color.bg, justifyContent: "center", alignItems: "center", flexDirection: "column", gap: 36 }}>
      <PixelCorners exitAt={out} />
      <Words text={title} start={8} exitAt={out} size={theme.size.title} />
      <PixelLabel delay={beats(1.5)} exitAt={out}>{note}</PixelLabel>
    </AbsoluteFill>
  );
}
