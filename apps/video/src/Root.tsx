import { Composition } from "remotion";
import { HeroVideo, DURATION_S, FPS } from "./HeroVideo";
import { Submissao, DURACAO_FRAMES } from "./Submissao";
import { Launch, defaultCopy } from "./Launch";
import { FPS as LAUNCH_FPS } from "./motion";
import { TOTAL_FRAMES } from "./timeline";

export const Root = () => (
  <>
    <Composition
      id="Launch"
      component={Launch}
      durationInFrames={TOTAL_FRAMES}
      fps={LAUNCH_FPS}
      width={1920}
      height={1080}
      defaultProps={{ copy: defaultCopy, musicVolume: 0.12, sfx: true }}
    />
    <Composition id="HeroVideo" component={HeroVideo} durationInFrames={DURATION_S * FPS} fps={FPS} width={1920} height={1080} />
    <Composition id="Submissao" component={Submissao} durationInFrames={DURACAO_FRAMES} fps={FPS} width={1920} height={1080} />
    <Composition id="HeroVertical" component={HeroVideo} durationInFrames={DURATION_S * FPS} fps={FPS} width={1080} height={1920} />
  </>
);
