"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeftIcon, ArrowTopRightOnSquareIcon, CheckCircleIcon, ExclamationTriangleIcon, XCircleIcon,
} from "@heroicons/react/24/outline";
import { caminhoProjeto, consultar, legivel, type Projeto } from "@/lib/operador";
import {
  acimaDaCapacidade, divisaoOtif, filtrarPedidos, flag, num, ocupacaoPorVeiculo, viagensMaisCaras,
  type FiltroPedidos, type KpiEntrega, type PainelEntrega,
} from "@/lib/dashboard";
import { BarraSegmentada, ListaDeBarras, TabelaDoGrafico } from "./Graficos";
import "../operador.css";
import "./dashboard.css";

const reais = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const inteiro = new Intl.NumberFormat("pt-BR");
const pct = (v: number, casas = 1) => v.toLocaleString("pt-BR", { maximumFractionDigits: casas, minimumFractionDigits: casas }) + "%";
const POR_PAGINA = 50;

function valorKpi(k: KpiEntrega) {
  if (k.valor == null) return "Sem valor";
  return k.chave === "custo_frete_por_entrega" ? reais.format(k.valor) : pct(k.valor, 2);
}

function Kpi({ k }: { k: KpiEntrega }) {
  const c = k.conta;
  return <article className="dash-kpi">
    <h3>{k.titulo}</h3>
    <p className="dash-kpi-valor">{valorKpi(k)}</p>
    {c && <p className="dash-conta">
      {c.multiplicador !== 1 && <>{c.multiplicador} × </>}{c.numerador_descricao} <strong>({c.numerador})</strong>
      {" "}÷ {c.denominador_descricao} <strong>({String(c.denominador)})</strong></p>}
    {c ? <p className="dash-status" data-ok={c.confere}>
      {c.confere ? <CheckCircleIcon aria-hidden /> : <XCircleIcon aria-hidden />}
      {c.confere ? "Conta refeita a partir dos dados confere" : "Conta refeita não confere"}</p>
      : <p className="dash-status"><ExclamationTriangleIcon aria-hidden />Conta não refeita</p>}
    {k.formula && <details className="op-details"><summary>Definição aprovada</summary><p className="op-muted">{k.formula}</p></details>}
  </article>;
}

function Pedidos({ painel }: { painel: PainelEntrega }) {
  const [busca, buscar] = useState("");
  const [filtro, filtrar] = useState<FiltroPedidos>("todos");
  const [pagina, irPara] = useState(0);
  const lista = useMemo(() => filtrarPedidos(painel.pedidos, busca, filtro), [painel.pedidos, busca, filtro]);
  const paginas = Math.max(1, Math.ceil(lista.length / POR_PAGINA));
  const atual = Math.min(pagina, paginas - 1);
  const s = (v?: string) => flag(v) ? "Sim" : "Não";
  return <section className="op-card op-wide" aria-labelledby="dash-pedidos"><h2 id="dash-pedidos">Pedidos</h2>
    <div className="op-inline dash-filtros">
      <label>Buscar pedido ou viagem<input value={busca} onChange={e => { buscar(e.target.value); irPara(0); }} inputMode="numeric" /></label>
      <label>Mostrar<select value={filtro} onChange={e => { filtrar(e.target.value as FiltroPedidos); irPara(0); }}>
        <option value="todos">Todos</option><option value="fora_otif">Fora do OTIF</option>
        <option value="atrasados">Fora do prazo</option><option value="incompletos">Incompletos</option></select></label>
    </div>
    <p className="op-muted" role="status">{inteiro.format(lista.length)} pedido(s){painel.truncado && " · lista limitada às primeiras linhas"}</p>
    <div className="dash-rolagem"><table className="dash-tabela-dados">
      <thead><tr><th scope="col">Pedido</th><th scope="col">Viagem</th><th scope="col">Frete rateado</th><th scope="col">Previsto</th>
        <th scope="col">Realizado</th><th scope="col">Itens</th><th scope="col">No prazo</th><th scope="col">Completo</th><th scope="col">OTIF</th></tr></thead>
      <tbody>{lista.slice(atual * POR_PAGINA, (atual + 1) * POR_PAGINA).map(p => <tr key={p.pedido_id}>
        <td>{p.pedido_id}</td><td>{p.viagem_id}</td>
        <td>{num(p.custo_frete_rateado) == null ? "—" : reais.format(num(p.custo_frete_rateado)!)}</td>
        <td>{p.data_prevista || "—"}</td><td>{p.data_realizada || "—"}</td><td>{p.qt_entregue ?? "—"}/{p.qt_itens ?? "—"}</td>
        <td data-ok={flag(p.no_prazo)}>{s(p.no_prazo)}</td><td data-ok={flag(p.completo)}>{s(p.completo)}</td>
        <td data-ok={flag(p.otif)}><strong>{s(p.otif)}</strong></td></tr>)}</tbody>
    </table></div>
    {paginas > 1 && <div className="op-actions dash-paginas">
      <button disabled={atual === 0} onClick={() => irPara(atual - 1)}>Anterior</button>
      <span className="op-muted">Página {atual + 1} de {paginas}</span>
      <button disabled={atual >= paginas - 1} onClick={() => irPara(atual + 1)}>Próxima</button></div>}
  </section>;
}

function Painel({ painel }: { painel: PainelEntrega }) {
  const e = painel.entrega;
  const x = e.execucao ?? {};
  const otif = useMemo(() => divisaoOtif(painel.pedidos), [painel.pedidos]);
  const frota = useMemo(() => ocupacaoPorVeiculo(painel.viagens), [painel.viagens]);
  const caras = useMemo(() => viagensMaisCaras(painel.viagens), [painel.viagens]);
  const acima = useMemo(() => acimaDaCapacidade(painel.viagens), [painel.viagens]);
  const unidade = frota[0]?.unidade || "";
  return <>
    <section className="op-card op-wide dash-cabecalho" aria-label="Execução entregue">
      <div className="op-row"><div>
        <p className="op-muted">Entrega promovida · {x.project_id} · destino {painel.destination}</p>
        <h1>Frete, OTIF e ocupação</h1></div>
        {e.sintetico !== false && <span className="dash-selo">Dados sintéticos</span>}</div>
      <dl className="dash-fatos">
        <div><dt>Execução</dt><dd className="op-hash">{painel.run_id.slice(0, 12)}</dd></div>
        <div><dt>Versão do plano</dt><dd className="op-hash">{x.plan_version?.slice(0, 12)}</dd></div>
        <div><dt>Entrevista</dt><dd>revisão {x.context_revision}</dd></div>
        <div><dt>Executor</dt><dd>{x.executor}{x.llm_real ? " · LLM real" : ""}</dd></div>
        <div><dt>Ingestão</dt><dd>{x.ingestao?.nivel?.toUpperCase() ?? "—"} · lote {x.dataset}</dd></div>
        <div><dt>Volume</dt><dd>{inteiro.format(painel.pedidos.length)} pedidos · {inteiro.format(painel.viagens.length)} viagens</dd></div>
      </dl>
      {painel.publicacao && <p className="op-muted">Publicado também no BigQuery {painel.publicacao.projeto}.{painel.publicacao.dataset}
        {painel.publicacao.console && <> · <a className="op-link" href={painel.publicacao.console} target="_blank" rel="noreferrer">abrir dataset<ArrowTopRightOnSquareIcon aria-hidden /></a></>}</p>}
    </section>

    <section className="dash-kpis op-wide" aria-label="Indicadores">{(e.kpis ?? []).map(k => <Kpi key={k.chave} k={k} />)}</section>

    <section className="op-card op-wide" aria-labelledby="dash-otif"><h2 id="dash-otif">OTIF dos pedidos elegíveis</h2>
      <p className="op-muted">Um pedido só conta no OTIF quando chega no prazo <strong>e</strong> completo. {inteiro.format(otif.total)} pedidos elegíveis.</p>
      <BarraSegmentada titulo="Divisão dos pedidos elegíveis ao OTIF" total={otif.total}
        partes={otif.partes.map(p => ({ nome: p.nome, valor: p.n,
          detalhe: `${inteiro.format(p.n)} (${otif.total ? pct((100 * p.n) / otif.total) : "0%"})` }))} />
      <TabelaDoGrafico titulo="OTIF" colunas={["Situação", "Pedidos", "Participação"]}
        linhas={otif.partes.map(p => [p.nome, inteiro.format(p.n), otif.total ? pct((100 * p.n) / otif.total) : "—"])} />
    </section>

    <section className="op-card" aria-labelledby="dash-frota"><h2 id="dash-frota">Ocupação por veículo</h2>
      <p className="op-muted">Carga ÷ capacidade das viagens de cada veículo{unidade && ` (${unidade})`}, como no indicador. A linha vertical marca 100% da capacidade.</p>
      <ListaDeBarras titulo="Ocupação por veículo" referencia={{ valor: 100, rotulo: "100%" }}
        barras={frota.map(v => ({ rotulo: v.veiculo, valor: v.pct, texto: pct(v.pct),
          dica: <>{inteiro.format(v.viagens)} viagem(ns) · {inteiro.format(Math.round(v.carga))} de {inteiro.format(Math.round(v.capacidade))} {v.unidade}</> }))} />
      <TabelaDoGrafico titulo="Ocupação por veículo" colunas={["Veículo", "Viagens", "Carga", "Capacidade", "Ocupação"]}
        linhas={frota.map(v => [v.veiculo, v.viagens, inteiro.format(Math.round(v.carga)), inteiro.format(Math.round(v.capacidade)), pct(v.pct)])} />
      {acima.length > 0 && <div className="dash-alerta" role="note"><ExclamationTriangleIcon aria-hidden /><div>
        <strong>{acima.length} viagem(ns) acima da capacidade</strong>
        <ul>{acima.slice(0, 8).map(v => <li key={v.viagem_id}>Viagem {v.viagem_id} · veículo {v.veiculo_id} · {inteiro.format(num(v.carga) ?? 0)} de {inteiro.format(num(v.capacidade) ?? 0)} {v.unidade}</li>)}</ul>
      </div></div>}
    </section>

    <section className="op-card" aria-labelledby="dash-caras"><h2 id="dash-caras">Viagens com maior custo por entrega</h2>
      <p className="op-muted">As {caras.length} viagens mais caras por entrega elegível.</p>
      <ListaDeBarras titulo="Custo por entrega por viagem"
        barras={caras.map(v => ({ rotulo: `Viagem ${v.viagem_id}`, valor: v.custo, texto: reais.format(v.custo),
          dica: <>Veículo {v.veiculo_id} · {v.n_entregas} entrega(s) · frete total {reais.format(num(v.custo_frete_total) ?? 0)}</> }))} />
      <TabelaDoGrafico titulo="Viagens com maior custo por entrega" colunas={["Viagem", "Veículo", "Entregas", "Frete total", "Por entrega"]}
        linhas={caras.map(v => [v.viagem_id ?? "", v.veiculo_id ?? "", v.n_entregas ?? "", reais.format(num(v.custo_frete_total) ?? 0), reais.format(v.custo)])} />
    </section>

    <section className="op-card op-wide" aria-labelledby="dash-regras"><h2 id="dash-regras">Regras aplicadas</h2>
      <p className="op-muted">Cada regra veio da entrevista, com a evidência e o teste que a garante no pipeline.</p>
      <ul className="dash-regras">{(e.regras ?? []).map(r => <li key={r.chave}>
        <div className="op-row"><strong>{r.titulo}</strong><span className="op-hash">{typeof r.valor === "object" ? JSON.stringify(r.valor) : String(r.valor)}</span></div>
        <p className="op-muted">{legivel(r.status || "")}{r.papel && ` por ${legivel(r.papel)}`}
          {r.metricas.length > 0 && ` · afeta ${r.metricas.map(m => legivel(m)).join(", ")}`}</p>
        {r.evidencias.filter(ev => ev.excerpt).slice(0, 2).map(ev => <blockquote key={ev.id}>“{ev.excerpt}” <small>{ev.locator}</small></blockquote>)}
        {r.testes.length ? <p className="dash-testes">{r.testes.map(t => <span key={t.nome} className="dash-status" data-ok={t.status === "pass"}>
          {t.status === "pass" ? <CheckCircleIcon aria-hidden /> : <XCircleIcon aria-hidden />}{t.nome} · {t.status === "pass" ? "passou" : t.status}</span>)}</p>
          : <p className="dash-status"><ExclamationTriangleIcon aria-hidden />Sem teste automatizado: conferir na revisão humana</p>}
      </li>)}</ul>
    </section>

    <Pedidos painel={painel} />

    <section className="op-card op-wide" aria-labelledby="dash-execucao"><h2 id="dash-execucao">Como a entrega foi construída</h2>
      <dl className="dash-fatos">
        <div><dt>Duração</dt><dd>{x.duracao_s != null ? `${inteiro.format(Math.round(x.duracao_s))} s` : "—"}</dd></div>
        <div><dt>Modelos escritos</dt><dd>{x.escritas ?? 0}</dd></div>
        <div><dt>Falhas e correções</dt><dd>{x.falhas ?? 0} falha(s) · {x.correcoes ?? 0} correção(ões)</dd></div>
        <div><dt>Recusas da política</dt><dd>{x.recusas ?? 0}</dd></div>
        <div><dt>Custo de LLM</dt><dd>{x.custo_usd ? `US$ ${x.custo_usd.toLocaleString("pt-BR")}` : "sem custo"}</dd></div>
        <div><dt>Fontes perfiladas</dt><dd>{(x.fontes_perfiladas ?? []).join(", ") || "—"}</dd></div>
      </dl>
      {!!x.linha_do_tempo?.length && <details className="op-details"><summary>Linha do tempo da execução</summary>
        <ol className="op-timeline">{x.linha_do_tempo.map((p, i) => <li key={i} data-tom={p.classe === "falha" || p.classe === "erro" ? "falha" : p.classe === "ok" ? "ok" : "neutro"}>
          <time>{p.t}</time><div><strong>{p.rotulo}</strong><span className="op-muted"> · {p.etapa}</span>
            {p.detalhe && <div className="op-event-msg">{p.detalhe}</div>}</div></li>)}</ol></details>}
      {e.indisponivel && Object.keys(e.indisponivel).length > 0 && <p className="op-warning">Indisponível nesta entrega: {Object.values(e.indisponivel).join("; ")}.</p>}
    </section>
  </>;
}

export function EntregaDashboard({ projeto }: { projeto: string }) {
  const [painel, mostrar] = useState<PainelEntrega | null>(null);
  const [aviso, avisar] = useState("");
  useEffect(() => {
    const controle = new AbortController();
    (async () => {
      try {
        const base = caminhoProjeto(projeto);
        const estado = await consultar<Projeto>(base, undefined, controle.signal);
        if (estado.run?.state !== "promovida") {
          avisar(estado.run ? `A execução atual está em "${legivel(estado.run.state)}". O dashboard mostra entregas promovidas (depois da aprovação 2).`
            : "Ainda não há execução para este projeto.");
          return;
        }
        mostrar(await consultar<PainelEntrega>(base + "/runs/" + encodeURIComponent(estado.run.run_id) + "/painel", undefined, controle.signal));
      } catch (err) {
        if (!controle.signal.aborted) avisar((err as Error).message);
      }
    })();
    return () => controle.abort();
  }, [projeto]);

  return <main className="op dash" lang="pt-BR">
    <header className="op-head"><div><Link href="/operador" className="op-logo" aria-label="Painel do operador">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/korda-wordmark-white.svg" alt="Korda" width="78" height="22" /></Link>
      <span>Dashboard da entrega</span></div><Link href="/operador" className="op-link"><ArrowLeftIcon />Painel do operador</Link></header>
    <div className="op-body"><div className="op-grid">
      {painel ? <Painel painel={painel} /> : aviso
        ? <p className="op-error op-wide" role="alert">{aviso}</p>
        : <p className="op-muted op-wide" role="status">Carregando a entrega promovida…</p>}
    </div></div>
  </main>;
}
