<img src="docs/assets/readme/hero.png" alt="Korda. Human judgment, agent hands." width="100%">

Korda turns client conversations into approved plans and tested data deliveries. AI agents interview the client, write the plan, build the models and run the tests. A person approves the plan before anything runs and approves the delivery before it ships.

Team **Undefined** · **Hack Brasil 2026** · [MIT](LICENSE)

## The problem

For a data consultancy, building is no longer the bottleneck. Understanding the client is. Business rules live in people's heads ("cancelled invoices don't count", "the truck fills up by weight"), acceptance tests get written late or never, and documentation and lineage are left for later. Every misunderstanding comes back as rework after delivery.

Korda makes that knowledge explicit: each rule has evidence from the conversation, each rule becomes a test, and nothing ships without a human signature.

## How it works

<img src="docs/assets/readme/how-it-works.png" alt="Four steps (Understand, Plan, Build and test, Deliver) with two human approvals: after Plan and after Deliver" width="100%">

Four steps, two signatures. Agents do the work in between; a person decides at each gate.

| | Step | What happens |
| --- | --- | --- |
| 01 | **Understand** | Agents interview the client's team, inspect the sources and write down what is still unclear. A gap stays a gap until someone answers it: nothing is assumed. |
| 02 | **Plan** | Indicators, business rules and acceptance tests go into one versioned plan, with the evidence behind each rule. |
| ◆ | **Approval 1** | A person signs off this version of the plan. Change the plan and the approval no longer applies. |
| 03 | **Build & test** | Agents write the models and run the tests in an isolated environment. They get at most three fixes per step, then stop and ask a person. |
| 04 | **Deliver** | Results are shown next to the tests they passed. |
| ◆ | **Approval 2** | A person authorizes promoting the delivery to its destination. Passing tests is not enough. |

## The demo

A fictional carrier with synthetic ERP, TMS and CT-e (Brazilian freight invoice) data, produced by a seeded generator, and three indicators:

- **Freight cost per delivery**: valid CT-e, deduplicated and allocated across the orders they cover.
- **OTIF**: orders delivered on time **and** in full.
- **Vehicle occupancy**: load over capacity, per trip and overall.

<img src="docs/assets/readme/pipeline.png" alt="ERP, TMS and CT-e sources flow through bronze, silver (deduplicated, cancelled removed, allocated) and gold layers into the three KPIs" width="100%">

What runs in this repository:

- **Interview over WhatsApp.** Text and transcribed audio become claims with evidence, open gaps and immutable context revisions. [`services/context`](services/context/README.md)
- **Versioned plan.** Each KPI references its sources, keys, rules, formula, denominator and acceptance checks; an open question blocks only the affected KPI. [`services/planning`](services/planning/README.md)
- **Agent build in a sandbox.** An LLM harness (Claude Code CLI or an LLM API) builds bronze, silver and gold layers with DuckDB and dbt inside a Docker container with no network. It can write only to `models/`; protected tests, sources and expected answers are out of reach. [`services/execution`](services/execution/README.md) · [`infra/sandbox`](infra/sandbox/Dockerfile)
- **Run graph and operator panel.** At `/run`, in Live mode, the graph follows a real run step by step and its two gates call the operator: **Approve** signs off the plan and starts the build, **Promote** authorizes and ships the delivery. At `/operador`, review the plan and its evidence in detail, follow the harness (attempts, tokens, estimated cost) and download the package. [`apps/web`](apps/web/README.md)
- **Delivery.** After Approval 2, the package is promoted to a local folder and, optionally, published to BigQuery with a Looker Studio dashboard. [BigQuery guide](docs/destino-bigquery.md)

## Why the numbers can be trusted

<img src="docs/assets/readme/worked-example.png" alt="Four CT-e rows: a naive average gives R$ 237.50; deduplicating, removing the cancelled CT-e and allocating by weight gives R$ 166.67" width="100%">

The same four freight invoices give two different answers:

| CT-e | Value | Status | Orders |
| --- | --- | --- | --- |
| A1 | R$ 300 | authorized | P1 (100 kg), P2 (200 kg) |
| A1 | R$ 300 | authorized, **duplicate** | same |
| B2 | R$ 200 | authorized | P3 (50 kg) |
| C3 | R$ 150 | **cancelled** | P4 (80 kg) |

- **Naive:** (300 + 300 + 200 + 150) / 4 = **R$ 237.50**. Wrong.
- **With the rules from the interview:** drop the duplicate A1, drop C3 and its order, allocate A1 by weight (P1 = 100, P2 = 200), P3 = 200. 500 / 3 = **R$ 166.67**.

Each rule becomes a test the build must pass: unique CT-e key, no cancelled CT-e in silver, allocation sums back to the invoice total, KPI equals the expected value. This example is checked by hand in [`evaluation/golden/tests`](evaluation/golden/tests/test_golden.py).

Results are also measured by an **independent evaluator**: golden answers computed by separate code that never imports the data generator, plus a sensitivity check that fails if turning off any single correction leaves the KPIs unchanged. The evaluator runs offline, outside the agent's reach. In recorded rehearsals with a real LLM, the agent built all models from scratch and matched the golden answers with 0 divergences on scenario 01 and on scenario 02 (different column names, allocation by volume, an extra exclusion rule), in about 70 seconds and US$ 0.20 of notional cost each. [Rehearsal log](services/execution/korda_execution/harness/README.md) · [Golden answers](evaluation/golden/README.md)

All data, rules and results here are synthetic. They show the method on the demo; they are not commercial validation.

## Architecture

<img src="docs/assets/readme/architecture.png" alt="WhatsApp interview, context service, planner, Approval 1, harness and sandbox, delivery package, Approval 2, destination; the operator panel follows every step" width="100%">

| Part | Path | Stack |
| --- | --- | --- |
| Context: interview, evidence, gaps | [`services/context/`](services/context/README.md) | FastAPI, PostgreSQL, Procrastinate |
| Planning: rules, tests, versioned plan | [`services/planning/`](services/planning/README.md) | Python, JSON Schema contracts |
| Execution: harness, build, delivery | [`services/execution/`](services/execution/README.md) | Python, DuckDB, dbt, Docker |
| Experience: landing, run graph, operator panel | [`apps/web/`](apps/web/README.md) | Next.js, TypeScript, Tailwind, React Flow |
| Evaluation: golden answers, measurement | [`evaluation/`](evaluation/golden/README.md) | Python |

The harness runs on the host; every tool the model calls executes inside the sandbox, so the LLM key never enters it. Approvals and run state are recorded on the host. Shared contracts (context, plan, ingestion, events) are versioned in [`packages/contracts/`](packages/contracts/). More in [docs/architecture.md](docs/architecture.md).

## Guardrails

- Approval 1 authorizes one version of the plan. Approval 2 authorizes promotion to one destination.
- Missing information stays missing: the agent asks, it does not invent rules.
- At most three fixes per step, then the run stops and asks a person.
- The executor writes only the models it is allowed to; it cannot change sources, acceptance tests or expected answers.
- OTIF requires on time **and** in full. Fixing an indicator does not prove financial savings.

## Run the full product

Everything below uses synthetic data and needs **no API keys**: the default executor (`roteirizado`) writes reference models instead of calling an LLM, so a judge can reproduce the whole flow for free. Plan → Approval 1 → build and tests in the sandbox → Approval 2 → promoted delivery takes about 20 seconds on a laptop.

**Requirements:** Linux or macOS, Python 3.11+, Docker usable by a non-root user, and Node 20+ with pnpm for the panel.

### 1. Setup (once)

From the repository root:

```bash
python3 -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements-worker.txt
docker build -t korda-sandbox:dev infra/sandbox
python data/synthetic/generator/generate.py --empresa 01_demo
```

### 2. Option A: the whole flow in the terminal

```bash
export KORDA_EXECUTOR=roteirizado
mkdir -p runs/preparo
python -m services.planning.korda_planning \
  packages/contracts/context/v0.1.0/examples/02_rateio_confirmado.json \
  --nivel-ingestao n0 --destino revisao-logistica --custo-estimado-centavos 0 \
  > runs/preparo/plano-n0.json
PLANO=runs/preparo/plano-n0.json; REVISOR="Judge"; RUN_ID=judge-001
VERSAO=$(python -c 'import json,sys; print(json.load(open(sys.argv[1]))["plan_version"])' "$PLANO")

python -m services.execution.korda_execution registrar "$PLANO"
python -m services.execution.korda_execution decidir-plano demo-01 "$VERSAO" aprovar --pessoa "$REVISOR"   # Approval 1
python -m services.execution.korda_execution executar "$PLANO" --run-id "$RUN_ID"                         # build + tests in the sandbox
python -m services.execution.korda_execution consultar "$RUN_ID"                                          # state: aguardando_aprovacao_entrega
python -m services.execution.korda_execution decidir-entrega "$RUN_ID" aprovar --pessoa "$REVISOR"        # Approval 2
python -m services.execution.korda_execution promover "$RUN_ID" revisao-logistica                         # state: promovida
```

What to look at:

- `runs/worker/revisao/judge-001/`: `eventos.jsonl` (every step), `resultados/kpis.json`, `infra/models/*.sql` and the dbt artifacts.
- `runs/worker/entregas/revisao-logistica/judge-001/`: the promoted package, with `entrega.json`, `decisoes.md` (each rule, its evidence and its test), `execucao.md` and `manifesto.json` (SHA-256 of every file).

Then measure the run against the independent golden answers (offline, outside the flow). Expected: `"divergencias": 0`.

```bash
python3 -m evaluation.worker.avaliador --empresa 01_demo \
  --resultados runs/worker/revisao/judge-001/resultados --fontes data/synthetic/output/01_demo
```

### 3. Option B: the same flow in the interface

Write a synthetic, fully confirmed interview revision (no WhatsApp or PostgreSQL needed), then start the operator service in one terminal:

```bash
PYTHONPATH=services/planning python -m korda_planning.demo --exports runs/exports --projeto demo
export KORDA_OPERADOR_TOKEN=$(python -c 'import secrets; print(secrets.token_urlsafe(32))')
echo "$KORDA_OPERADOR_TOKEN"   # needed by the web app below
KORDA_OPERADOR_PROJETO=demo KORDA_OPERADOR_EXPORTS=runs/exports \
  python -m services.execution.korda_execution.operador_http          # listens on 127.0.0.1:8790
```

And the web app in another terminal, with the same token:

```bash
cd apps/web
export KORDA_OPERADOR_URL=http://127.0.0.1:8790 KORDA_OPERADOR_TOKEN=<token from above>
pnpm install --frozen-lockfile
pnpm build
pnpm exec next start --hostname 127.0.0.1
```

Open <http://127.0.0.1:3000/run> and switch **Mode** to **Live**:

1. Type `demo` in **Project id** and click **Connect**.
2. Click **Import latest interview revision**. The plan appears in the graph.
3. Type your name in **Who approves** and click **Approve** (Approval 1). The build starts in the sandbox and the graph updates as each step runs; with the default executor the agent node reads "Deterministic executor · no LLM".
4. When the build and tests pass, click **Promote** (Approval 2). The last node reads "Delivered to …".

The same flow, with the plan's rules and evidence, the harness activity, the three KPI values and the package download, is at <http://127.0.0.1:3000/operador>. Details: [panel guide](docs/entrevista-planejamento-painel.md).

### 4. Optional: let the AI agent build it

To see the agent write the models instead of the reference SQL, set a real executor before step 2 (or before starting the operator in step 3). This calls an LLM and **uses your quota or credits**.

- `claude_cli`: Claude Code with your Claude plan login, no API key. Run `claude /login` first, unset `ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN`, `CLAUDE_CODE_OAUTH_TOKEN` and `CLAUDE_CODE_USE_*`, and install `requirements-harness.txt`.
- `chat`: an LLM API, with `KORDA_LLM_CHAVE`.

```bash
export KORDA_EXECUTOR=claude_cli KORDA_PERMITIR_LLM_REAL=1
```

With a real executor, a build plan written by the LLM is required before Approval 1: in the terminal, run `planejar` on the plan and continue with the file it writes; in the panel, click **Gerar plano de construção**. In the recorded rehearsals this build took about 70 seconds and US$ 0.20 of notional cost. Full steps: [execution guide](services/execution/README.md) · [harness and variables](services/execution/korda_execution/harness/README.md).

### Just the interface

Without Docker or Python, `cd apps/web && pnpm install && pnpm dev` serves the landing at `/` and the run graph at `/run`. Its **Simulation** and **Replay** modes play a synthetic run (not a live execution); **Live** needs the operator from Option B.

Repository check (structure and links): `python3 scripts/check_repo.py`.

## Repository map

| Path | What it holds |
| --- | --- |
| `apps/web/` | Landing page, run graph and operator panel |
| `apps/video/` | Landing hero video and launch video (Remotion) |
| `services/` | Context, planning and execution backends |
| `packages/contracts/` | Versioned contracts shared between parts |
| `data/synthetic/` | Fictional companies and the seeded ERP/TMS/CT-e generator ([details](data/synthetic/README.md)) |
| `evaluation/` | Independent golden answers and measurement |
| `infra/` | Sandbox image, simulated client systems, context deploy |
| `integration/` | End-to-end test from interview to worker |
| `design-system/` | Logos, tokens and brand rules |
| `docs/` | Scope, architecture, workflow and guides (in Portuguese) |

## Limits

- Synthetic data only. No real personal data and no real client connectors.
- The local Docker sandbox is not production isolation: it shares the host kernel.
- One case, up to three sources, three indicators. A cloud sandbox is described, not deployed.

## Team

Built by Team Undefined for Hack Brasil 2026:
**Leunam Sousa** ([@leeunam](https://github.com/leeunam)),
**José Lima** ([@jlimaz](https://github.com/jlimaz)),
**Marcus Felipe** ([@m4rcusml](https://github.com/m4rcusml)) and
**Gabriel Marques** ([@Gabriel-smm](https://github.com/Gabriel-smm)).

Contributing: [CONTRIBUTING.md](CONTRIBUTING.md) · AI agents: [AGENTS.md](AGENTS.md).

## License

[MIT](LICENSE) · Copyright © 2026 Undefined.
