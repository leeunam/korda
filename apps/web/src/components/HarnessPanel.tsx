"use client";

import { useEffect, useState } from "react";
import { CpuChipIcon, SparklesIcon } from "@heroicons/react/24/outline";
import {
  consultar, legivel, legivelEvento, tomEvento,
  type Atividade, type Execucao, type Harness, type Medicao, type Plano,
} from "@/lib/operador";

const numero = new Intl.NumberFormat("pt-BR");
const dolar = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "USD", maximumFractionDigits: 4 });
const reais = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const hora = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", second: "2-digit" });

/** Qual harness o operador local vai usar. Vem da configuração do servidor, não de uma escolha no painel. */
export function HarnessBadge({ harness }: { harness: Harness }) {
  return <p className="op-harness" data-testid="harness" data-llm={harness.llm_real}>
    <CpuChipIcon aria-hidden />
    <span>Harness <strong>{harness.executor}</strong></span>
    {harness.llm_real
      ? <span>{harness.modelo} · LLM real{harness.orcamento_usd != null && <> · teto {dolar.format(harness.orcamento_usd)} por etapa</>}</span>
      : <span>sem chamada a LLM</span>}
  </p>;
}

export function MedicaoResumo({ medicao, titulo }: { medicao: Medicao; titulo: string }) {
  const itens: [string, string][] = [];
  if (medicao.chamadas != null) itens.push(["Chamadas", numero.format(medicao.chamadas)]);
  if (medicao.tentativas != null) itens.push(["Tentativas", numero.format(medicao.tentativas)]);
  if (medicao.turnos != null) itens.push(["Turnos", numero.format(medicao.turnos)]);
  if (medicao.tokens_entrada != null || medicao.tokens_saida != null)
    itens.push(["Tokens (entrada / saída)", `${numero.format(medicao.tokens_entrada ?? 0)} / ${numero.format(medicao.tokens_saida ?? 0)}`]);
  if (medicao.custo_usd != null) itens.push(["Custo estimado", dolar.format(medicao.custo_usd) +
    (medicao.custo_centavos != null ? ` (${reais.format(medicao.custo_centavos / 100)})` : "") + (medicao.custo_completo === false ? " · incompleto" : "")]);
  if (medicao.duracao_s != null) itens.push(["Duração", `${numero.format(Math.round(medicao.duracao_s))} s`]);
  if (!itens.length) return null;
  return <div className="op-measure" data-testid="medicao">
    <h4>{titulo}{medicao.synthetic && <small> · sintética, sem LLM real</small>}</h4>
    <dl>{itens.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
  </div>;
}

/**
 * Etapa anterior à aprovação 1 quando o executor usa LLM: uma chamada à API escreve o plano de construção.
 * Pronto, ele vira uma nova versão do plano; com lacunas, devolve perguntas para a descoberta.
 */
export function PlanejamentoIA({ plano, harness, bloqueado, planejar }: {
  plano: Plano; harness: Harness; bloqueado: boolean; planejar: () => void;
}) {
  const p = plano.planning;
  const construcao = plano.construction;
  if (!harness.exige_construcao) return null;
  return <div className="op-inset" data-testid="planejamento-ia">
    <h3><SparklesIcon aria-hidden className="op-inline-icon" />Plano de construção por IA</h3>
    {construcao?.document ? <>
      <p className="op-muted">Escrito por <strong>{construcao.model || "modelo não informado"}</strong>
        {construcao.synthetic && <> · <strong>sintético</strong> (cliente de teste, sem LLM)</>}.
        A aprovação 1 cobre este documento: qualquer mudança gera outra versão do plano.</p>
      <details className="op-details" open><summary>Documento de construção</summary>
        <pre className="op-doc" data-testid="construcao">{construcao.document}</pre></details>
    </> : p?.state === "planejando" ? <p role="status" className="op-progress">
      O modelo está escrevendo o plano de construção. Esta página acompanha o resultado.</p>
    : p?.state === "perguntas" ? <>
      <p className="op-warning" role="status">A IA não encontrou contexto suficiente para construir. Leve estas perguntas à descoberta
        e importe a revisão respondida; nenhum plano novo foi gerado.</p>
      <ul className="op-gaps" data-testid="perguntas-ia">{(p.perguntas || []).map((q, i) => <li key={i}>
        {q.pergunta || q.lacuna || "Pergunta sem texto"}
        {(q.motivo || q.metricas_afetadas?.length) && <div><small>
          {q.motivo}{q.motivo && q.metricas_afetadas?.length ? " · " : ""}
          {q.metricas_afetadas?.length ? "afeta " + q.metricas_afetadas.map(legivel).join(", ") : ""}</small></div>}
      </li>)}</ul>
    </> : <>
      <p className="op-muted">O executor <strong>{harness.executor}</strong> constrói a partir de um plano escrito pela IA.
        {harness.llm_real && <> Gerar o plano faz uma chamada a <strong>{harness.modelo}</strong> e {harness.cobranca === "assinatura" ? "usa a cota do plano do login" : "consome créditos"}.</>}
        {" "}Depois, revise o documento e decida a aprovação 1.</p>
      {p?.state === "falhou" && <p className="op-error" role="alert">{p.erro || "O planejamento falhou."}</p>}
      {plano.state === "aguardando_aprovacao" && <button className="op-primary" disabled={bloqueado} onClick={planejar}>
        {p?.state === "falhou" ? "Tentar o planejamento novamente" : "Gerar plano de construção"}</button>}
    </>}
    {p?.medicao && <MedicaoResumo medicao={p.medicao} titulo="Medição do planejamento" />}
  </div>;
}

/** Linha do tempo do harness (eventos.jsonl da execução). Atualiza enquanto o worker trabalha. */
export function AtividadeHarness({ base, run }: { base: string; run: Execucao }) {
  const [atividade, mostrar] = useState<Atividade | null>(null);
  const [erro, informar] = useState("");
  const ativo = ["enfileirada", "executando"].includes(run.state);
  const url = base + "/runs/" + encodeURIComponent(run.run_id) + "/eventos";

  useEffect(() => {
    const controle = new AbortController();
    let aguardando = false;
    async function buscar() {
      if (aguardando) return;
      aguardando = true;
      try {
        const lida = await consultar<Atividade>(url, undefined, controle.signal);
        if (!controle.signal.aborted) { mostrar(lida); informar(""); }
      } catch (e) {
        if (!controle.signal.aborted) informar((e as Error).message);
      } finally { aguardando = false; }
    }
    void buscar();
    const timer = ativo ? window.setInterval(buscar, 2000) : undefined;
    return () => { controle.abort(); window.clearInterval(timer); };
  }, [url, ativo, run.state]);

  const eventos = atividade?.eventos ?? [];
  return <div className="op-inset" data-testid="atividade">
    <div className="op-row"><h3>Atividade do harness</h3>
      {ativo && <span className="op-progress" role="status">Ao vivo</span>}</div>
    {erro && <p className="op-error" role="alert">{erro}</p>}
    {atividade?.medicao && <MedicaoResumo medicao={atividade.medicao} titulo="Medição da construção" />}
    {eventos.length ? <>
      {atividade?.truncado && <p className="op-muted"><small>Mostrando os eventos mais recentes.</small></p>}
      <ol className="op-timeline" aria-live={ativo ? "polite" : "off"}>
        {[...eventos].reverse().map((e, i) => <li key={eventos.length - i} data-tom={tomEvento(e.type)}>
          <time dateTime={e.ts}>{hora.format(new Date(e.ts))}</time>
          <div>
            <strong>{legivelEvento(e.type)}</strong>
            <span className="op-muted"> · {e.step}{e.attempt && e.attempt > 1 ? ` · tentativa ${e.attempt}` : ""}</span>
            {e.message && ![e.type, legivelEvento(e.type).toLowerCase()].includes(e.message.toLowerCase()) &&
              <div className="op-event-msg">{e.message}</div>}
          </div>
        </li>)}
      </ol>
    </> : !erro && <p className="op-muted">{ativo ? "Aguardando os primeiros eventos do worker." : "Nenhum evento registrado para esta execução."}</p>}
  </div>;
}
