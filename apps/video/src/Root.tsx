import { Composition } from "remotion";
import { HeroVideo, DURATION_S, FPS } from "./HeroVideo";

export const Root = () => (
  <>
    <Composition id="HeroVideo" component={HeroVideo} durationInFrames={DURATION_S * FPS} fps={FPS} width={1920} height={1080} />
    <Composition id="HeroVertical" component={HeroVideo} durationInFrames={DURATION_S * FPS} fps={FPS} width={1080} height={1920} />
  </>
);
