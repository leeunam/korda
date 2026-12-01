import { ProductScene, type Shot } from "../components/ProductScene";
import { exitOf, WIDE } from "./shared";

// Live /run: the plan is done, approval 1 waits; the operator names the approver and approves.
export function Plan({ step, title }: { step: string; title: string }) {
  const shots: Shot[] = [
    { src: "run/run-002-plan.png", at: 0, cam: [{ at: 0, ...WIDE }, { at: 1.5, cx: 600, cy: 260, w: 760 }] },
    { src: "run/run-003-approver.png", at: 6, cam: [{ at: 6, cx: 600, cy: 260, w: 760 }, { at: 7, cx: 1250, cy: 230, w: 620 }] },
  ];
  return <ProductScene step={step} title={title} shots={shots} exitAt={exitOf("plan")} />;
}
