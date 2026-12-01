// Live mode: the /run graph reads the real operator (plan, run, harness events) and
// translates that state into the same RunEvent stream the simulation uses.
import type { RunEvent, StepId } from "./events";
import { legivelEvento, type Atividade, type EventoHarness, type Projeto } from "./operador";

/** Name of the single acceptance check the worker reports (dbt build + protected tests). */
export const LIVE_TEST = "dbt build + protected tests";

const AGENT_WORK = new Set([
  "run_started", "plan_read", "source_profiled", "document_ready", "build_started", "agent_finished",
  "query_finished", "measurement_saved", "models_preserved", "docs_generated", "package_built",
]);
const FAILURE = new Set(["dbt_failed", "test_failed", "query_failed", "fix_failed", "run_failed", "intervention_requested", "docs_failed", "package_failed"]);

const iso = (ms: number) => new Date(ms).toISOString();

function fromHarness(e: EventoHarness, runId: string): RunEvent | null {
  const base = { run_id: runId, attempt: e.attempt, ts: e.ts };
  const message = e.message ? `${legivelEvento(e.type)} · ${e.message}` : legivelEvento(e.type);
  const file = typeof e.dados?.caminho === "string" ? e.dados.caminho : typeof e.dados?.path === "string" ? e.dados.path : undefined;
  if (e.type === "file_written") return { ...base, step: "agent", type: "file_written", message, data: file ? { file } : undefined };
  if (e.type === "fix_started" || e.type === "fix_applied") return { ...base, step: "agent", type: "fix_applied", message };
  if (e.type === "tool_refused") return { ...base, step: "write_hook", type: "write_blocked", message };
  if (e.type === "dbt_passed") return { ...base, step: "run_dbt", type: "task_started", message };
  if (e.type === "test_passed") return { ...base, step: "run_dbt", type: "test_passed", message, data: { test: LIVE_TEST } };
  if (FAILURE.has(e.type)) return { ...base, step: "run_dbt", type: "test_failed", message, data: { test: LIVE_TEST } };
  if (AGENT_WORK.has(e.type)) return { ...base, step: "agent", type: "task_started", message };
  return null;
}

/**
 * Operator state → RunEvents. `anchor` (ms) dates the steps the operator records without a
 * timestamp (plan and gates before the run), so the order stays stable between polls.
 */
export function toRunEvents(projeto: Projeto, atividade: Atividade | null, anchor: number): RunEvent[] {
  const plan = projeto.plan;
  if (!plan) return [];
  const run = projeto.run && projeto.run.plan_version === plan.plan_version ? projeto.run : null;
  const runId = run?.run_id ?? plan.plan_version.slice(0, 12);
  const harness = (run && atividade?.run_id === run.run_id ? atividade.eventos : [])
    .map((e) => fromHarness(e, runId))
    .filter((e): e is RunEvent => e !== null)
    .sort((a, b) => Date.parse(a.ts) - Date.parse(b.ts));
  const first = harness.length ? Date.parse(harness[0].ts) : anchor;
  const last = harness.length ? Date.parse(harness[harness.length - 1].ts) : anchor;
  const ev = (step: StepId, type: RunEvent["type"], message: string, ms: number): RunEvent => ({ run_id: runId, step, type, message, attempt: null, ts: iso(ms) });

  const out: RunEvent[] = [
    ev("plan", "task_started", `Plan ${plan.plan_version.slice(0, 8)} from interview revision ${plan.context_revision}: ${Object.keys(plan.metrics).length} KPIs, ${Object.keys(plan.rules).length} rules`, first - 3000),
  ];
  if (["aguardando_aprovacao", "plano_rejeitado", "plano_aprovado"].includes(plan.state) || run) {
    out.push(ev("approval_1", "approval_requested", "Plan submitted for approval", first - 2000));
  }
  if (plan.state === "plano_aprovado" || run) out.push(ev("approval_1", "approval_granted", "Plan approved by the operator", first - 1000));
  out.push(...harness);
  if (run && ["aguardando_aprovacao_entrega", "entrega_rejeitada", "entrega_autorizada", "promovida"].includes(run.state)) {
    out.push(ev("approval_2", "approval_requested", `Delivery to ${run.destination} awaits approval`, last + 1000));
  }
  if (run && ["entrega_autorizada", "promovida"].includes(run.state)) {
    out.push(ev("approval_2", "approval_granted", "Delivery approved by the operator", last + 2000));
    out.push(ev("deliver", "task_started", `Promoting to ${run.destination}`, last + 3000));
  }
  if (run?.state === "promovida") {
    const where = run.publicacao ? `BigQuery ${run.publicacao.projeto ?? ""}.${run.publicacao.dataset ?? ""}` : run.destination;
    out.push(ev("deliver", "run_completed", `Delivered to ${where}`, last + 4000));
  }
  return out;
}

/** Next operator commands for a gate, in order. Empty when the gate is not actionable. */
export function commandsFor(step: "approval_1" | "approval_2", projeto: Projeto, pessoa: string): { acao: string; dados: Record<string, unknown> }[] {
  const plan = projeto.plan;
  const run = projeto.run;
  if (step === "approval_1" && plan) {
    if (plan.state === "aguardando_aprovacao") {
      return [
        { acao: "decidir-plano", dados: { plan_version: plan.plan_version, aprovar: true, pessoa } },
        { acao: "executar", dados: { plan_version: plan.plan_version } },
      ];
    }
    if (plan.state === "plano_aprovado" && !run) return [{ acao: "executar", dados: { plan_version: plan.plan_version } }];
  }
  if (step === "approval_2" && run) {
    const ids = { run_id: run.run_id, plan_version: run.plan_version };
    if (run.state === "aguardando_aprovacao_entrega") {
      return [
        { acao: "decidir-entrega", dados: { ...ids, aprovar: true, pessoa } },
        { acao: "promover", dados: ids },
      ];
    }
    if (run.state === "entrega_autorizada") return [{ acao: "promover", dados: ids }];
  }
  return [];
}
