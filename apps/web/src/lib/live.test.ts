import { describe, expect, it } from "vitest";
import { deriveState } from "./derive";
import { LIVE_TEST, commandsFor, toRunEvents } from "./live";
import type { Atividade, Projeto } from "./operador";

const plan = (state: string) => ({
  plan_version: "5e5cf543b7fbe4df", state, context_id: "whatsapp:demo", context_revision: 2, context_sha256: "a",
  destination: "entrega-demo", cost_estimate_brl_cents: 0, ingestion_level: "n0",
  metrics: { otif_pct: {}, ocupacao_pct: {}, custo_frete_por_entrega: {} }, rules: { completo: {} }, gaps: [],
});
const run = (state: string) => ({ run_id: "run-1", state, plan_version: "5e5cf543b7fbe4df", destination: "entrega-demo", kpis: null, avaliacao: null, arquivos: [] });
const atividade = (types: string[]): Atividade => ({
  run_id: "run-1", truncado: false, medicao: null,
  eventos: types.map((type, i) => ({ step: "construcao", type, message: "", attempt: 1, ts: new Date(Date.UTC(2026, 10, 30, 12, 0, i)).toISOString(), dados: {} })),
});
const ANCHOR = Date.UTC(2026, 10, 30, 11, 0, 0);

describe("toRunEvents", () => {
  it("shows nothing before the operator has a plan", () => {
    expect(toRunEvents({ project_id: "p", source: null, plan: null, run: null }, null, ANCHOR)).toEqual([]);
  });

  it("waits on approval 1 while the plan awaits a decision", () => {
    const view = deriveState(toRunEvents({ project_id: "p", source: null, plan: plan("aguardando_aprovacao"), run: null }, null, ANCHOR));
    expect(view.gates.approval_1).toBe("waiting");
    expect(view.nodes.plan).toBe("done");
    expect(view.nodes.agent).toBe("pending");
  });

  it("maps a running build to the agent and dbt nodes", () => {
    const events = toRunEvents({ project_id: "p", source: null, plan: plan("plano_aprovado"), run: run("executando") }, atividade(["run_started", "file_written", "dbt_passed"]), ANCHOR);
    const view = deriveState(events);
    expect(view.gates.approval_1).toBe("approved");
    expect(view.nodes.run_dbt).toBe("running");
    expect(view.gates.approval_2).toBe("blocked");
  });

  it("opens approval 2 only after the protected tests pass", () => {
    const view = deriveState(toRunEvents({ project_id: "p", source: null, plan: plan("plano_aprovado"), run: run("aguardando_aprovacao_entrega") }, atividade(["run_started", "dbt_passed", "test_passed"]), ANCHOR));
    expect(view.tests).toEqual([expect.objectContaining({ test: LIVE_TEST, passed: true })]);
    expect(view.canPromote).toBe(true);
  });

  it("marks a failed run on the dbt node instead of hiding it", () => {
    const view = deriveState(toRunEvents({ project_id: "p", source: null, plan: plan("plano_aprovado"), run: run("falhou") }, atividade(["run_started", "run_failed"]), ANCHOR));
    expect(view.nodes.run_dbt).toBe("failed");
    expect(view.canPromote).toBe(false);
  });

  it("completes the delivery node once the operator promoted the run", () => {
    const view = deriveState(toRunEvents({ project_id: "p", source: null, plan: plan("plano_aprovado"), run: run("promovida") }, atividade(["run_started", "test_passed"]), ANCHOR));
    expect(view.gates.approval_2).toBe("approved");
    expect(view.nodes.deliver).toBe("done");
    expect(view.completed).toBe(true);
  });

  it("ignores events of another run", () => {
    const other = { ...atividade(["file_written"]), run_id: "run-0" };
    const events = toRunEvents({ project_id: "p", source: null, plan: plan("plano_aprovado"), run: run("executando") }, other, ANCHOR);
    expect(events.some((e) => e.type === "file_written")).toBe(false);
  });
});

describe("commandsFor", () => {
  const p = (planState: string, runState?: string): Projeto => ({ project_id: "p", source: null, plan: plan(planState), run: runState ? run(runState) : null });

  it("approval 1 records the decision with the person, then starts the run", () => {
    expect(commandsFor("approval_1", p("aguardando_aprovacao"), "Ana")).toEqual([
      { acao: "decidir-plano", dados: { plan_version: "5e5cf543b7fbe4df", aprovar: true, pessoa: "Ana" } },
      { acao: "executar", dados: { plan_version: "5e5cf543b7fbe4df" } },
    ]);
  });

  it("approval 2 authorizes then promotes; nothing to do before the run waits", () => {
    expect(commandsFor("approval_2", p("plano_aprovado", "aguardando_aprovacao_entrega"), "Ana").map((c) => c.acao)).toEqual(["decidir-entrega", "promover"]);
    expect(commandsFor("approval_2", p("plano_aprovado", "executando"), "Ana")).toEqual([]);
  });
});
