"""Publica no BigQuery o pacote já promovido, sob a autorização da aprovação 2.

Roda no host do operador, nunca na sandbox, e não envolve a IA. Só sobem os bytes que o
manifesto.json do pacote sela (conferidos por SHA-256). Cada execução carrega tabelas próprias
(`<tabela>__run_<id>`); depois de conferir as linhas, as views estáveis (`por_pedido`, `kpis`…)
passam a apontar para elas. Voltar uma versão é reapontar as views. Uma linha por publicação
vai para `korda_publicacoes`, por carga (o sandbox gratuito do BigQuery não aceita DML).

Configuração (ambiente do operador): KORDA_BQ_PROJETO, KORDA_BQ_DATASET, KORDA_BQ_LOCAL (padrão US)
e as credenciais padrão do Google (GOOGLE_APPLICATION_CREDENTIALS ou `gcloud auth application-default login`).
"""

from __future__ import annotations

import hashlib
import io
import json
import os
import re
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlencode

from .artefatos import _diretorio

PROJETO_GCP = re.compile(r"[a-z][a-z0-9-]{4,28}[a-z0-9]")
DATASET = re.compile(r"[A-Za-z_][A-Za-z0-9_]{0,1023}")
LOCAL = re.compile(r"[A-Za-z0-9-]{2,32}")
RELATORIO_LOOKER = re.compile(r"[A-Za-z0-9_-]{10,80}")
TABELA = re.compile(r"[a-z][a-z0-9_]{0,63}")
LIMITE_ARQUIVO = 64 * 1024**2
KPIS = ("custo_frete_por_entrega", "otif_pct", "ocupacao_pct")
AUDITORIA = "korda_publicacoes"
# Fontes do relatório do Looker Studio: sempre as views estáveis, nunca as tabelas __run_<id>.
FONTES_LOOKER = {"ds0": "kpis", "ds1": "por_pedido", "ds2": "por_viagem"}


class ErroPublicacao(ValueError):
    """A publicação no destino não pôde ser concluída ou conferida."""


@dataclass(frozen=True)
class ConfigBigQuery:
    projeto: str
    dataset: str
    local: str = "US"
    # Relatório modelo do Looker Studio (ID da URL). Com ele, o link copia o dashboard pronto.
    modelo_looker: str | None = None

    @classmethod
    def de_ambiente(cls, env) -> "ConfigBigQuery | None":
        projeto = env.get("KORDA_BQ_PROJETO", "").strip()
        if not projeto:
            return None
        dataset = env.get("KORDA_BQ_DATASET", "").strip()
        local = env.get("KORDA_BQ_LOCAL", "").strip() or "US"
        if not PROJETO_GCP.fullmatch(projeto):
            raise ValueError("KORDA_BQ_PROJETO deve ser o ID do projeto GCP (ex.: korda-demo-123456)")
        if not DATASET.fullmatch(dataset):
            raise ValueError("KORDA_BQ_DATASET deve ser o nome do dataset (letras, números e _)")
        if not LOCAL.fullmatch(local):
            raise ValueError("KORDA_BQ_LOCAL inválido (ex.: US, EU, southamerica-east1)")
        modelo = env.get("KORDA_LOOKER_MODELO", "").strip() or None
        if modelo is not None and not RELATORIO_LOOKER.fullmatch(modelo):
            raise ValueError("KORDA_LOOKER_MODELO deve ser o ID do relatório (o trecho depois de /reporting/ na URL)")
        return cls(projeto, dataset, local, modelo)

    def resumo(self) -> dict:
        return {"tipo": "bigquery", "projeto": self.projeto, "dataset": self.dataset, "local": self.local,
                "console": f"https://console.cloud.google.com/bigquery?project={self.projeto}&ws=!1m4!1m3!3m2!1s{self.projeto}!2s{self.dataset}",
                "looker": self.link_looker(), "looker_modelo": self.modelo_looker is not None}

    def link_looker(self) -> str:
        """Linking API do Looker Studio: abre um relatório novo, em edição, já ligado às views."""
        parametros = {"c.mode": "edit", "r.reportName": "Korda · Logística (dados sintéticos)"}
        if self.modelo_looker:
            # Copia o modelo e troca as fontes ds0/ds1/ds2 pelas views deste dataset.
            parametros = {"c.reportId": self.modelo_looker, **parametros}
        for alias, view in FONTES_LOOKER.items():
            parametros.update({
                f"ds.{alias}.connector": "bigQuery", f"ds.{alias}.type": "TABLE",
                f"ds.{alias}.projectId": self.projeto, f"ds.{alias}.billingProjectId": self.projeto,
                f"ds.{alias}.datasetId": self.dataset, f"ds.{alias}.tableId": view,
                f"ds.{alias}.datasourceName": f"Korda · {view}",
            })
        return "https://datastudio.google.com/reporting/create?" + urlencode(parametros)


def ler_selado(pasta: Path, relativo: str, selado: dict) -> bytes:
    """Bytes de um arquivo do pacote, sem seguir links, iguais aos do manifesto.json selado."""
    meta = selado.get(relativo)
    if not isinstance(meta, dict):
        raise ErroPublicacao(f"{relativo} não consta no manifesto do pacote")
    pai, nome = os.path.split(relativo)
    with _diretorio(pasta / pai if pai else pasta) as fd:
        arquivo = os.open(nome, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=fd)
        with os.fdopen(arquivo, "rb") as entrada:
            dados = entrada.read(LIMITE_ARQUIVO + 1)
    if len(dados) != meta.get("bytes") or hashlib.sha256(dados).hexdigest() != meta.get("sha256"):
        raise ErroPublicacao(f"{relativo} difere do manifesto do pacote")
    return dados


def tabelas_do_pacote(pasta: Path, run_id: str, plan_version: str) -> list[tuple[str, bytes, int]]:
    """(tabela, Parquet, linhas esperadas) para cada resultado do pacote promovido."""
    import pyarrow as pa
    import pyarrow.csv as pacsv
    import pyarrow.parquet as pq

    with _diretorio(pasta) as fd:
        arquivo = os.open("manifesto.json", os.O_RDONLY | os.O_NOFOLLOW, dir_fd=fd)
        with os.fdopen(arquivo, "rb") as entrada:
            manifesto = json.loads(entrada.read(4 * 1024**2 + 1))
    selado = manifesto.get("arquivos") if isinstance(manifesto, dict) else None
    if not isinstance(selado, dict):
        raise ErroPublicacao("manifesto.json do pacote sem inventário")

    def parquet(tabela) -> bytes:
        saida = io.BytesIO()
        pq.write_table(tabela, saida)
        return saida.getvalue()

    publicado_em = datetime.now(timezone.utc).isoformat(timespec="seconds")
    tabelas = []
    for nome in ("por_pedido", "por_viagem"):
        tabela = pacsv.read_csv(io.BytesIO(ler_selado(pasta, f"dados/{nome}.csv", selado)))
        tabelas.append((nome, parquet(tabela), tabela.num_rows))
    bruto = json.loads(ler_selado(pasta, "dados/kpis.json", selado))["kpis"]
    colunas = {k: pa.array([None if bruto.get(k) is None else float(bruto[k])], pa.float64()) for k in KPIS}
    colunas.update(run_id=pa.array([run_id]), plan_version=pa.array([plan_version]),
                   publicado_em=pa.array([publicado_em]))
    tabelas.append(("kpis", parquet(pa.table(colunas)), 1))
    if "dados/prata/linhas.json" in selado:
        linhas = json.loads(ler_selado(pasta, "dados/prata/linhas.json", selado))
        for nome, esperado in sorted(linhas.items()):
            if not TABELA.fullmatch(nome) or type(esperado) is not int or esperado < 0:
                raise ErroPublicacao(f"tabela prata inválida em linhas.json: {nome}")
            tabelas.append((nome, ler_selado(pasta, f"dados/prata/{nome}.parquet", selado), esperado))
    return tabelas


class ClienteBigQuery:
    """Adaptador fino sobre google-cloud-bigquery. Os testes usam um adaptador falso com a mesma interface."""

    def __init__(self, cfg: ConfigBigQuery):
        from google.api_core.exceptions import NotFound
        from google.cloud import bigquery

        self.bq, self.NotFound, self.local = bigquery, NotFound, cfg.local
        self.cliente = bigquery.Client(project=cfg.projeto, location=cfg.local)

    def verificar_dataset(self, dataset: str) -> None:
        try:
            encontrado = self.cliente.get_dataset(dataset)
        except self.NotFound:
            raise ErroPublicacao(f"o dataset {dataset} não existe; crie-o no console do BigQuery") from None
        # Carga com região diferente da do dataset volta como um 400 opaco ("Error: 3848323").
        if (encontrado.location or "").lower() != self.local.lower():
            raise ErroPublicacao(f"o dataset {dataset} está em {encontrado.location}, mas KORDA_BQ_LOCAL={self.local}; "
                                 f"defina KORDA_BQ_LOCAL={encontrado.location}")

    def carregar(self, tabela: str, parquet: bytes, *, anexar: bool = False) -> int:
        modo = self.bq.WriteDisposition.WRITE_APPEND if anexar else self.bq.WriteDisposition.WRITE_TRUNCATE
        config = self.bq.LoadJobConfig(source_format=self.bq.SourceFormat.PARQUET, write_disposition=modo)
        self.cliente.load_table_from_file(io.BytesIO(parquet), tabela, job_config=config).result(timeout=600)
        return self.cliente.get_table(tabela).num_rows

    def apontar_view(self, view: str, origem: str, descricao: str) -> None:
        try:
            atual = self.cliente.get_table(view)
        except self.NotFound:
            atual = None
        if atual is not None and atual.table_type != "VIEW":
            raise ErroPublicacao(f"{view} já existe como tabela; a Korda não sobrescreve tabelas que não criou")
        tabela = atual or self.bq.Table(view)
        tabela.view_query = f"SELECT * FROM `{origem}`"
        tabela.description = descricao
        if atual is None:
            self.cliente.create_table(tabela)
        else:
            self.cliente.update_table(tabela, ["view_query", "description"])


def publicar(pasta: Path, run_id: str, plan_version: str, cfg: ConfigBigQuery, cliente=None) -> dict:
    """Carrega as tabelas da execução, confere as linhas e só então reaponta as views estáveis."""
    cliente = cliente or ClienteBigQuery(cfg)
    dataset = f"{cfg.projeto}.{cfg.dataset}"
    cliente.verificar_dataset(dataset)
    tabelas = tabelas_do_pacote(Path(pasta), run_id, plan_version)
    sufixo = re.sub(r"[^a-z0-9_]", "_", run_id)[:32]
    carregadas = {}
    for nome, dados, esperado in tabelas:
        destino = f"{dataset}.{nome}__run_{sufixo}"
        linhas = cliente.carregar(destino, dados)
        if linhas != esperado:
            raise ErroPublicacao(f"{destino}: {linhas} linhas no BigQuery, {esperado} no pacote")
        carregadas[nome] = linhas
    # As views só mudam depois de todas as cargas conferidas.
    descricao = f"Korda · execução {run_id} · plano {plan_version} · dados sintéticos"
    for nome in carregadas:
        cliente.apontar_view(f"{dataset}.{nome}", f"{dataset}.{nome}__run_{sufixo}", descricao)
    import pyarrow as pa
    import pyarrow.parquet as pq

    publicado_em = datetime.now(timezone.utc).isoformat(timespec="seconds")
    registro = pa.table({"run_id": [run_id], "plan_version": [plan_version], "publicado_em": [publicado_em],
                         "tabelas": [json.dumps(carregadas, sort_keys=True)]})
    saida = io.BytesIO()
    pq.write_table(registro, saida)
    cliente.carregar(f"{dataset}.{AUDITORIA}", saida.getvalue(), anexar=True)
    return {**cfg.resumo(), "run_id": run_id, "plan_version": plan_version, "publicado_em": publicado_em,
            "tabelas": carregadas}
