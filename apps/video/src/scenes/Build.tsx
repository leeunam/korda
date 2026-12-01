import { ProductScene, type Shot } from "../components/ProductScene";
import { exitOf } from "./shared";

// Live /run while the worker builds: frames captured every ~0.6 s from the real run.
const FRAMES = Array.from({ length: 19 }, (_, i) => `run/run-${String(i + 4).padStart(3, "0")}-build-executando.png`);
export function Build({ step, title }: { step: string; title: string }) {
  const shots: Shot[] = FRAMES.map((src, i) => ({
    src,
    at: i * 0.6,
    cam: [{ at: 0, cx: 620, cy: 450, w: 1120 }, { at: 6, cx: 1150, cy: 470, w: 820 }],
  }));
  return <ProductScene step={step} title={title} shots={shots} exitAt={exitOf("build")} />;
}
