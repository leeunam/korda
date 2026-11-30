export type Lacuna = {
  id?: string; question?: string; pergunta?: string; motivo?: string; mensagem?: string; detail?: string;
  key?: string; topic?: string; rule_key?: string; campo?: string; state?: string; blocking?: boolean;
};
export type Fonte = {
  revision: number; context_id: string; sha256: string; estado: string;
  pendencias?: Lacuna[]; lacunas?: Lacuna[]; regras?: Record<string, Regra>;
};
export type Regra = { value?: unknown; status?: string; state?: string; evidence_ids?: string[]; confirmed_by?: { role: string } | null };
export type Plano = {
  plan_version: string; state: string; context_id: string; context_revision: number; context_sha256: string;
  destination: string; cost_estimate_brl_cents: number | null; ingestion_level: string;
  metrics: Record<string, { unit?: string; formula?: string; state?: string }>;
  rules: Record<string, Regra>; gaps: Lacuna[];
  /** Plano de construção escrito pela IA (planejar); entra na versão coberta pela aprovação 1. */
  construction?: Construcao | null;
  /** Onde a promoção escreve: a pasta local e, se configurado no operador, o BigQuery. */
  destination_target?: Alvo;
  planning?: Planejamento | null;
};
export type Construcao = { document: string; model?: string; synthetic?: boolean };
export type PerguntaIA = { pergunta?: string; lacuna?: string; metricas_afetadas?: string[]; motivo?: string };
export type Medicao = {
  executor?: string; modelo?: string | null; synthetic?: boolean; chamadas?: number; tentativas?: number; turnos?: number;
  tokens_entrada?: number; tokens_saida?: number; custo_usd?: number | null; custo_centavos?: number | null;
  custo_completo?: boolean; orcamento_usd?: number; duracao_s?: number;
};
export type Planejamento = {
  state: "planejando" | "pronto" | "perguntas" | "falhou"; erro?: string; perguntas?: PerguntaIA[]; medicao?: Medicao | null;
};
/** Executor configurado no processo do operador. O painel não escolhe o executor nem vê a chave. */
export type Harness = { executor: string; modelo: string | null; llm_real: boolean; exige_construcao: boolean; orcamento_usd: number | null;
  /** `assinatura`: login do plano (claude_cli), custo nocional; `api`: cobrado por uso. */
  cobranca?: "api" | "assinatura" | null };
export type EventoHarness = { step: string; type: string; message: string; attempt: number | null; ts: string; dados: Record<string, unknown> };
export type Atividade = { run_id: string; eventos: EventoHarness[]; truncado: boolean; medicao: Medicao | null };
export type Execucao = {
  run_id: string; state: string; plan_version: string; destination: string;
  kpis: Record<string, number | null> | null;
  avaliacao: { aprovado: boolean; classe: string; divergencias: number; comparados?: Record<string, number> } | null;
  arquivos: string[];
  publicacao?: Publicacao | null;
};
export type Alvo = { tipo: "pasta" | "bigquery"; nome: string; projeto?: string; dataset?: string; local?: string; console?: string; looker?: string; looker_modelo?: boolean };
export type Publicacao = Alvo & { run_id: string; plan_version: string; publicado_em: string; tabelas: Record<string, number> };
export type Projeto = { project_id: string; source: Fonte | null; plan: Plano | null; run: Execucao | null; harness?: Harness };

export const nomeMetrica: Record<string, string> = {
  custo_frete_por_entrega: "Custo de frete por entrega", otif_pct: "OTIF", ocupacao_pct: "Ocupação dos veículos",
};
const estados: Record<string, string> = {
  pronto: "Pronta para planejamento", pendente: "Aguardando informações", rascunho: "Rascunho",
  aguardando_aprovacao: "Aguardando aprovação do plano", plano_aprovado: "Plano aprovado",
  plano_rejeitado: "Plano rejeitado", enfileirada: "Aguardando o worker", executando: "Em execução", falhou: "Execução interrompida",
  aguardando_aprovacao_entrega: "Aguardando aprovação da entrega", entrega_autorizada: "Entrega autorizada",
  entrega_rejeitada: "Entrega rejeitada", promovida: "Entrega promovida", invalidada: "Versão substituída",
};

export function legivel(valor: string) {
  return (estados[valor] || nomeMetrica[valor] || valor.replaceAll("_", " "));
}

const eventos: Record<string, string> = {
  run_started: "Execução iniciada", source_profiled: "Fonte inspecionada", plan_read: "Plano aprovado consultado",
  document_ready: "Documento de construção pronto", build_started: "Construção iniciada", file_written: "Modelo escrito",
  agent_finished: "Agente terminou", tool_refused: "Ferramenta recusada pela política", query_finished: "Consulta SQL",
  query_failed: "Consulta SQL falhou", dbt_passed: "dbt passou", dbt_failed: "dbt falhou", test_passed: "Build e testes passaram", test_failed: "Build ou teste falhou",
  fix_started: "Correção iniciada", fix_applied: "Correção aplicada", fix_failed: "Correção falhou",
  intervention_requested: "Intervenção humana necessária", models_preserved: "Modelos guardados para diagnóstico",
  measurement_saved: "Medição registrada", docs_generated: "Documentação do dbt gerada", docs_failed: "Documentação do dbt falhou",
  package_built: "Pacote de entrega montado", package_failed: "Pacote de entrega não montado", run_failed: "Execução falhou",
};

export function legivelEvento(tipo: string) {
  return eventos[tipo] || tipo.replaceAll("_", " ");
}

/** Tom do evento na linha do tempo: falhas e recusas em destaque, sucessos em verde. */
export function tomEvento(tipo: string): "falha" | "ok" | "neutro" {
  if (/(failed|refused|intervention)/.test(tipo)) return "falha";
  if (/(passed|applied|built|ready|generated)/.test(tipo)) return "ok";
  return "neutro";
}

export function caminhoProjeto(id: string) {
  return "/api/operador/projetos/" + encodeURIComponent(id);
}

export async function consultar<T>(url: string, comando?: Record<string, unknown>, sinal?: AbortSignal): Promise<T> {
  const resposta = await fetch(url, {
    method: comando ? "POST" : "GET", cache: "no-store", signal: sinal,
    ...(comando ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(comando) } : {}),
  });
  const corpo = await resposta.json().catch(() => null);
  if (!resposta.ok || !corpo) throw new Error(typeof corpo?.error === "string" ? corpo.error :
    "O painel não conseguiu consultar o serviço local. Atualize o projeto para conferir o estado.");
  return corpo as T;
}
