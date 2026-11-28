import { ArrowTopRightOnSquareIcon, ChartBarIcon, CircleStackIcon } from "@heroicons/react/24/outline";
import type { Alvo, Publicacao } from "@/lib/operador";

const numero = new Intl.NumberFormat("pt-BR");
const data = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "medium" });

/** Antes da aprovação 2: deixa explícito onde a promoção vai escrever. */
export function AlvoEntrega({ alvo }: { alvo: Alvo }) {
  return <div className="op-inset" data-testid="alvo-entrega"><h3>Onde a entrega será publicada</h3>
    {alvo.tipo === "bigquery" ? <p className="op-muted"><CircleStackIcon aria-hidden className="op-inline-icon" />
      Pasta local <strong>{alvo.nome}</strong> e <strong>BigQuery {alvo.projeto}.{alvo.dataset}</strong> ({alvo.local}).
      Cada execução cria tabelas próprias; as views <span className="op-hash">por_pedido</span>, <span className="op-hash">por_viagem</span>,
      {" "}<span className="op-hash">kpis</span> e as prata passam a apontar para esta execução depois da conferência das linhas.</p>
      : <p className="op-muted">Pasta local <strong>{alvo.nome}</strong> no host do operador.</p>}
  </div>;
}

/** Depois da promoção: o que foi publicado no BigQuery e conferido. */
export function PublicacaoBigQuery({ publicacao }: { publicacao: Publicacao }) {
  return <div className="op-inset" data-testid="publicacao-bigquery">
    <div className="op-row"><h3>Publicado no BigQuery</h3>
      {publicacao.console && <a className="op-link" href={publicacao.console} target="_blank" rel="noreferrer">
        Abrir dataset <ArrowTopRightOnSquareIcon aria-hidden /></a>}</div>
    <p className="op-muted">{publicacao.projeto}.{publicacao.dataset} · {data.format(new Date(publicacao.publicado_em))} · linhas conferidas</p>
    <div className="op-measure"><dl>{Object.entries(publicacao.tabelas).map(([t, n]) =>
      <div key={t}><dt className="op-hash">{t}</dt><dd>{numero.format(n)} linha(s)</dd></div>)}</dl></div>
    {publicacao.looker && <div className="op-files">
      <a href={publicacao.looker} target="_blank" rel="noreferrer" data-testid="looker">
        <ChartBarIcon aria-hidden />Montar dashboard no Looker Studio<ArrowTopRightOnSquareIcon aria-hidden /></a>
      <p className="op-muted"><small>Abre um relatório novo, ligado às views <span className="op-hash">kpis</span>,
        {" "}<span className="op-hash">por_pedido</span> e <span className="op-hash">por_viagem</span>. Salve-o uma vez; as próximas promoções atualizam os dados.</small></p>
    </div>}
  </div>;
}
