import { AbsoluteFill } from "remotion";
import { DataField } from "../components/DataField";
import { PixelCorners } from "../components/Pixel";
import { Words } from "../components/Words";
import { beats } from "../motion";
import { theme } from "../theme";
import { scene, exitOf, Center, Halo } from "./shared";

export function Chaos({ title }: { title: string }) {
  const s = scene("chaos");
  return (
    <AbsoluteFill style={{ background: theme.color.bg }}>
      <DataField t0={s.start} appearAt={0} />
      <Halo />
      <Center>
        <Words text={title} start={beats(1.5)} exitAt={exitOf("chaos")} size={theme.size.title} />
      </Center>
      <PixelCorners />
    </AbsoluteFill>
  );
}
