// Dados do dashboard da entrega promovida (GET runs/<id>/painel no operador).
// As linhas vêm dos CSVs do pacote: números e flags chegam como texto ("1"/"0").

import type { Publicacao } from "./operador";

export type Pedido = Partial<Record<
  "pedido_id" | "viagem_id" | "elegivel_custo" | "custo_frete_rateado" | "data_prevista" | "data_realizada" |
  "elegivel_otif" | "no_prazo" | "completo" | "otif" | "qt_itens" | "qt_entregue", string>>;
export type Viagem = Partial<Record<
  "viagem_id" | "veiculo_id" | "tipo_viagem" | "n_entregas" | "carga" | "capacidade" | "unidade" | "ocupacao" |
  "acima_capacidade" | "custo_frete_total" | "custo_por_entrega", string>>;

export type Conta = {
  numerador: string; denominador: number | string; multiplicador: number; valor: string; confere: boolean;
  fonte: string; numerador_descricao: string; denominador_descricao: string;
};
export type KpiEntrega = {
  chave: string; titulo: string; valor: number | null; unidade?: string; formula?: string; conta?: Conta | null;
};
export type RegraEntrega = {
  chave: string; titulo: string; valor: unknown; status?: string; papel?: string | null;
  evidencias: { id: string; locator?: string; excerpt?: string }[]; metricas: string[];
  testes: { nome: string; descricao?: string; status?: string }[];
};
export type PassoExecucao = { t: string; tipo: string; rotulo: string; classe: string; detalhe?: string; etapa?: string };
export type Entrega = {
  entrega_version?: string; sintetico?: boolean;
  execucao?: {
    run_id?: string; project_id?: string; plan_version?: string; dataset?: string; context_revision?: number;
    executor?: string; llm_real?: boolean; custo_usd?: number | null; tentativas?: number | null; duracao_s?: number | null;
    escritas?: number; falhas?: number; correcoes?: number; recusas?: number; fontes_perfiladas?: string[];
    linha_do_tempo?: PassoExecucao[]; ingestao?: { nivel?: string } | null;
  };
  kpis?: KpiEntrega[]; regras?: RegraEntrega[];
  estrutura?: { camadas?: unknown; modelos?: unknown[]; testes?: unknown[] };
  indisponivel?: Record<string, string>;
};
export type PainelEntrega = {
  run_id: string; destination: string; entrega: Entrega; pedidos: Pedido[]; viagens: Viagem[];
  truncado: boolean; publicacao: Publicacao | null;
};

export function num(valor: string | undefined | null): number | null {
  if (valor == null || valor.trim() === "") return null;
  const n = Number(valor);
  return Number.isFinite(n) ? n : null;
}

const um = (v?: string) => v === "1" || v?.toLowerCase() === "true";

/** Partes do OTIF entre os pedidos elegíveis. OTIF exige no prazo E completo. */
export type ParteOtif = { chave: "otif" | "atrasado" | "incompleto" | "ambos"; nome: string; n: number };
export function divisaoOtif(pedidos: Pedido[]): { partes: ParteOtif[]; total: number } {
  const partes: ParteOtif[] = [
    { chave: "otif", nome: "No prazo e completo", n: 0 },
    { chave: "atrasado", nome: "Completo, fora do prazo", n: 0 },
    { chave: "incompleto", nome: "No prazo, incompleto", n: 0 },
    { chave: "ambos", nome: "Fora do prazo e incompleto", n: 0 },
  ];
  let total = 0;
  for (const p of pedidos) {
    if (!um(p.elegivel_otif)) continue;
    total++;
    const prazo = um(p.no_prazo), completo = um(p.completo);
    partes[prazo && completo ? 0 : completo ? 1 : prazo ? 2 : 3].n++;
  }
  return { partes, total };
}

/** Ocupação por veículo como no KPI: soma da carga / soma da capacidade das suas viagens. */
export type OcupacaoVeiculo = { veiculo: string; viagens: number; carga: number; capacidade: number; pct: number; unidade: string };
export function ocupacaoPorVeiculo(viagens: Viagem[]): OcupacaoVeiculo[] {
  const grupos = new Map<string, OcupacaoVeiculo>();
  for (const v of viagens) {
    const carga = num(v.carga), capacidade = num(v.capacidade);
    if (carga == null || capacidade == null || !v.veiculo_id) continue;
    const g = grupos.get(v.veiculo_id) ?? { veiculo: v.veiculo_id, viagens: 0, carga: 0, capacidade: 0, pct: 0, unidade: v.unidade || "" };
    g.viagens++; g.carga += carga; g.capacidade += capacidade;
    grupos.set(v.veiculo_id, g);
  }
  return [...grupos.values()].filter(g => g.capacidade > 0)
    .map(g => ({ ...g, pct: (100 * g.carga) / g.capacidade }))
    .sort((a, b) => b.pct - a.pct || a.veiculo.localeCompare(b.veiculo));
}

export function viagensMaisCaras(viagens: Viagem[], n = 12): (Viagem & { custo: number })[] {
  return viagens.flatMap(v => { const custo = num(v.custo_por_entrega); return custo == null ? [] : [{ ...v, custo }]; })
    .sort((a, b) => b.custo - a.custo || String(a.viagem_id).localeCompare(String(b.viagem_id))).slice(0, n);
}

export function acimaDaCapacidade(viagens: Viagem[]): Viagem[] {
  return viagens.filter(v => um(v.acima_capacidade));
}

export type FiltroPedidos = "todos" | "fora_otif" | "atrasados" | "incompletos";
export function filtrarPedidos(pedidos: Pedido[], busca: string, filtro: FiltroPedidos): Pedido[] {
  const termo = busca.trim().toLowerCase();
  return pedidos.filter(p => {
    if (termo && !`${p.pedido_id ?? ""} ${p.viagem_id ?? ""}`.toLowerCase().includes(termo)) return false;
    if (filtro === "todos") return true;
    if (!um(p.elegivel_otif)) return false;
    if (filtro === "fora_otif") return !(um(p.no_prazo) && um(p.completo));
    if (filtro === "atrasados") return !um(p.no_prazo);
    return !um(p.completo);
  });
}

export const flag = um;
