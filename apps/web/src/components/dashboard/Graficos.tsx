"use client";

import { useState, type ReactNode } from "react";

/** Tabela equivalente ao gráfico: alívio de contraste e leitura por leitor de tela. */
export function TabelaDoGrafico({ titulo, colunas, linhas }: { titulo: string; colunas: string[]; linhas: (string | number)[][] }) {
  return <details className="dash-tabela"><summary>Ver tabela</summary>
    <table><caption className="sr-only">{titulo}</caption>
      <thead><tr>{colunas.map(c => <th key={c} scope="col">{c}</th>)}</tr></thead>
      <tbody>{linhas.map((l, i) => <tr key={i}>{l.map((v, j) => <td key={j}>{v}</td>)}</tr>)}</tbody>
    </table>
  </details>;
}

export type Parte = { nome: string; valor: number; detalhe: string };

/** Barra segmentada alta: um todo dividido em até 4 partes, legenda com os nomes, % dentro do bloco quando cabe. */
export function BarraSegmentada({ titulo, partes, total }: { titulo: string; partes: Parte[]; total: number }) {
  const [ativo, ativar] = useState<number | null>(null);
  const visiveis = partes.map((p, i) => ({ ...p, slot: i + 1, share: total ? p.valor / total : 0 }));
  return <figure className="dash-figura">
    <div className="dash-segmentos" role="img" aria-label={titulo + ": " + visiveis.map(p => `${p.nome} ${p.detalhe}`).join("; ")}
      onMouseLeave={() => ativar(null)}>
      {visiveis.filter(p => p.valor > 0).map(p => <div key={p.nome} className="dash-segmento" data-slot={p.slot}
        style={{ flexGrow: p.valor }} tabIndex={0} onMouseEnter={() => ativar(p.slot)} onFocus={() => ativar(p.slot)} onBlur={() => ativar(null)}
        aria-label={`${p.nome}: ${p.detalhe}`}>
        {p.share >= 0.08 && <span>{(p.share * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%</span>}
        {ativo === p.slot && <div className="dash-tooltip" role="tooltip"><strong>{p.nome}</strong>{p.detalhe}</div>}
      </div>)}
    </div>
    <ul className="dash-legenda">{visiveis.map(p => <li key={p.nome} data-vazio={p.valor === 0}>
      <i data-slot={p.slot} aria-hidden />{p.nome} <span>{p.detalhe}</span></li>)}</ul>
  </figure>;
}

export type Barra = { rotulo: string; valor: number; texto: string; dica: ReactNode; alerta?: string };

/** Barras horizontais de uma série, com linha de referência opcional (ex.: 100% da capacidade). */
export function ListaDeBarras({ titulo, barras, referencia, maximo }: {
  titulo: string; barras: Barra[]; referencia?: { valor: number; rotulo: string }; maximo?: number;
}) {
  const [ativo, ativar] = useState<number | null>(null);
  const topo = Math.max(maximo ?? 0, referencia?.valor ?? 0, ...barras.map(b => b.valor)) || 1;
  return <figure className="dash-figura" aria-label={titulo}>
    <ol className="dash-barras" onMouseLeave={() => ativar(null)}>
      {referencia && <li className="dash-ref" aria-hidden style={{ ["--x" as string]: `${(100 * referencia.valor) / topo}%` }}>
      </li>}
      {barras.map((b, i) => <li key={b.rotulo} tabIndex={0} aria-label={`${b.rotulo}: ${b.texto}${b.alerta ? ", " + b.alerta : ""}`}
        onMouseEnter={() => ativar(i)} onFocus={() => ativar(i)} onBlur={() => ativar(null)}>
        <span className="dash-rotulo">{b.rotulo}</span>
        <span className="dash-trilha"><span className="dash-barra" style={{ width: `${Math.max(0.5, (100 * b.valor) / topo)}%` }} /></span>
        <span className="dash-valor">{b.texto}{b.alerta && <em> · {b.alerta}</em>}</span>
        {ativo === i && <div className="dash-tooltip" role="tooltip"><strong>{b.rotulo}</strong>{b.dica}</div>}
      </li>)}
    </ol>
  </figure>;
}
