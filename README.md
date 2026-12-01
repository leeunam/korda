<p>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="design-system/logos/korda-wordmark-white.svg">
    <img src="design-system/logos/korda-wordmark-black.svg" alt="Korda" height="40">
  </picture>
</p>

<!-- image: <img src="docs/assets/readme/hero.png" alt="Korda: human judgment, agent hands" width="100%"> -->

### Human judgment, agent hands.

Korda turns client conversations into approved plans and tested data deliveries. AI agents interview the client, write the plan, build the models and run the tests. A person approves the plan before anything runs and approves the delivery before it ships.

Team **Undefined** · **Hack Brasil 2026** · [MIT](LICENSE)

## The problem

For a data consultancy, building is no longer the bottleneck. Understanding the client is. Business rules live in people's heads ("cancelled invoices don't count", "the truck fills up by weight"), acceptance tests get written late or never, and documentation and lineage are left for later. Every misunderstanding comes back as rework after delivery.

Korda makes that knowledge explicit: each rule has evidence from the conversation, each rule becomes a test, and nothing ships without a human signature.

## How it works

<!-- image: <img src="docs/assets/readme/how-it-works.png" alt="Four steps (Understand, Plan, Build and test, Deliver) with two human approvals: after Plan and after Deliver" width="100%"> -->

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

What runs in this repository:

- **Interview over WhatsApp.** Text and transcribed audio become claims with evidence, open gaps and immutable context revisions. [`services/context`](services/context/README.md)
- **Versioned plan.** Each KPI references its sources, keys, rules, formula, denominator and acceptance checks; an open question blocks only the affected KPI. [`services/planning`](services/planning/README.md)
- **Agent build in a sandbox.** An LLM harness (Claude Code CLI or an LLM API) builds bronze, silver and gold layers with DuckDB and dbt inside a Docker container with no network. It can write only to `models/`; protected tests, sources and expected answers are out of reach. [`services/execution`](services/execution/README.md) · [`infra/sandbox`](infra/sandbox/Dockerfile)
- **Operator panel.** Review the plan and its evidence, generate the build plan, start the run, follow the harness live (attempts, tokens, estimated cost) and give both approvals. [`apps/web`](apps/web/README.md)
- **Delivery.** After Approval 2, the package is promoted to a local folder and, optionally, published to BigQuery with a Looker Studio dashboard. [BigQuery guide](docs/destino-bigquery.md)

## Why the numbers can be trusted

<!-- image: <img src="docs/assets/readme/worked-example.png" alt="Four CT-e rows: a naive average gives R$ 237.50; deduplicating, removing the cancelled CT-e and allocating by weight gives R$ 166.67" width="100%"> -->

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

<!-- image: <img src="docs/assets/readme/architecture.png" alt="WhatsApp interview, context service, planner, Approval 1, harness and sandbox, delivery package, Approval 2, destination; the operator panel follows every step" width="100%"> -->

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

## Run it locally

The web app (landing at `/`, run graph at `/run`), with Node 20+ and pnpm:

```bash
cd apps/web
pnpm install
pnpm dev     # http://localhost:3000
```

The full flow, from a WhatsApp interview to a promoted delivery, needs Python 3.11+, Docker and the services above. Follow [From the interview to the delivery](docs/entrevista-planejamento-painel.md) and the [execution guide](services/execution/README.md). For a first dry run, the scripted executor uses reference models at zero LLM cost.

Repository check (structure and links):

```bash
python3 scripts/check_repo.py
```

## Repository map

| Path | What it holds |
| --- | --- |
| `apps/web/` | Landing page, run graph and operator panel |
| `apps/video/` | Landing hero video (Remotion) |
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
