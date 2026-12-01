import { AbsoluteFill } from "remotion";
import { PixelCorners } from "../components/Pixel";
import { Words } from "../components/Words";
import { theme } from "../theme";
import { sentenceStarts } from "../timeline";
import { exitOf, Center } from "./shared";

export function Hook({ lines }: { lines: [string, string] }) {
  const [a, b] = sentenceStarts("hook");
  const out = exitOf("hook");
  return (
    <AbsoluteFill style={{ background: theme.color.bg }}>
      <PixelCorners delay={b} exitAt={out} />
      <Center>
        <Words text={lines[0]} start={a} exitAt={b - 12} size={theme.size.title} />
      </Center>
      <Center>
        <Words text={lines[1]} start={b} exitAt={out} size={theme.size.title} style={{ maxWidth: 1400 }} />
      </Center>
    </AbsoluteFill>
  );
}
