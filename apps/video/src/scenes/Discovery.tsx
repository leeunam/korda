import { ProductScene, type Shot } from "../components/ProductScene";
import { exitOf, WIDE } from "./shared";

// Live /run: connect to the operator project and import the frozen interview revision.
const SIDEBAR = { cx: 1250, cy: 170, w: 620 };
export function Discovery({ step, title }: { step: string; title: string }) {
  const shots: Shot[] = [
    { src: "run/run-000-live.png", at: 0, cam: [{ at: 0, ...WIDE }, { at: 1, ...SIDEBAR }] },
    { src: "run/run-001-connected.png", at: 3, cam: [{ at: 3, ...SIDEBAR }] },
    { src: "run/run-002-plan.png", at: 6, cam: [{ at: 6, ...SIDEBAR }, { at: 7, ...WIDE }] },
  ];
  return <ProductScene step={step} title={title} shots={shots} exitAt={exitOf("discovery")} />;
}
