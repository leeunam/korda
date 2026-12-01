import { AbsoluteFill, useCurrentFrame } from "remotion";
import { Scene as HeroScene } from "../HeroVideo";
import { PixelText } from "../PixelText";
import { ROWS } from "../components/DataField";
import { PixelCorners } from "../components/Pixel";
import { Words } from "../components/Words";
import { FPS, STAGGER, enterP, exitP, mix, rise } from "../motion";
import { fontsReady, theme } from "../theme";
import { scene, exitOf } from "./shared";

export function Human({ line1, line2 }: { line1: string; line2: string }) {
  const frame = useCurrentFrame();
  const out = exitOf("human");
  const h = frame / FPS - 0.2;
  const push = mix(1, 1.06, enterP(frame, 0, scene("human").frames));
  const size = theme.size.title;
  return (
    <AbsoluteFill style={{ background: theme.color.bg, overflow: "hidden" }}>
      <AbsoluteFill style={{ justifyContent: "center", alignItems: "center", transform: `scale(${push})`, opacity: exitP(frame, out) }}>
        <Words text={line1} start={12} size={size} />
        <div style={rise(frame, 12 + STAGGER * 4, { dist: 24 })}>
          <PixelText text={line2} fontFamily={theme.font.display} fontSize={size} ready={fontsReady} />
        </div>
        <div style={{ marginTop: 20, width: 1920, display: "flex", justifyContent: "center" }}>
          <HeroScene t={h} width={1920} />
        </div>
      </AbsoluteFill>
      <PixelCorners />
    </AbsoluteFill>
  );
}

export { ROWS };
