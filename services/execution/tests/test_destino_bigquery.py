"""Publicação no BigQuery na promoção, com um adaptador falso (sem rede, sem GCP)."""

import io
import json
import unittest

import pyarrow.parquet as pq

from korda_execution.destino_bigquery import ConfigBigQuery, ErroPublicacao, tabelas_do_pacote
from korda_execution.operador import ErroOperador, Operador

from tests.test_operador_http import BaseOperador

CFG = ConfigBigQuery("korda-demo-123", "korda_logistica")
DATASET = "korda-demo-123.korda_logistica"


class BigQueryFalso:
    def __init__(self):
        self.tabelas, self.views, self.auditoria = {}, {}, []
        self.linhas_perdidas = 0

    def verificar_dataset(self, dataset):
        assert dataset == DATASET

    def carregar(self, tabela, parquet, *, anexar=False):
        dados = pq.read_table(io.BytesIO(parquet))
        if anexar:
            self.auditoria.extend(dados.to_pylist())
            return len(self.auditoria)
        self.tabelas[tabela] = dados
        return dados.num_rows - self.linhas_perdidas

    def apontar_view(self, view, origem, descricao):
        if view in self.tabelas:
            raise ErroPublicacao(f"{view} já existe como tabela")
        self.views[view] = origem


class TestDestinoBigQuery(BaseOperador):
    def setUp(self):
        super().setUp()
        self.op.fechar()
        self.bq = BigQueryFalso()
        self.op = Operador(self.projeto, raiz=self.raiz / "runs-bq", fontes=self.raiz / "fontes", fonte=self.fonte,
                           executar_run=self.executar, bigquery=CFG, cliente_bigquery=self.bq)
        self.addCleanup(self.op.fechar)

    def autorizar(self):
        v = self.aprovar()
        run = self.op.acao("executar", v)["run"]["run_id"]
        self.aguardar()
        v = {**v, "run_id": run}
        self.op.acao("decidir-entrega", {**v, "pessoa": "Revisor fictício", "aprovar": True})
        return v

    def test_promocao_publica_tabelas_da_execucao_e_reaponta_as_views(self):
        alvo = self.importar()["plan"]["destination_target"]
        self.assertEqual((alvo["tipo"], alvo["dataset"], alvo["nome"]), ("bigquery", "korda_logistica", "painel-demo"))
        v = self.autorizar()
        run = self.op.acao("promover", v)["run"]
        self.assertEqual(run["state"], "promovida")
        sufixo = v["run_id"]
        self.assertEqual(set(self.bq.views), {f"{DATASET}.{t}" for t in ("por_pedido", "por_viagem", "kpis")})
        self.assertEqual(self.bq.views[f"{DATASET}.kpis"], f"{DATASET}.kpis__run_{sufixo}")
        kpis = self.bq.tabelas[f"{DATASET}.kpis__run_{sufixo}"].to_pylist()[0]
        self.assertEqual((kpis["otif_pct"], kpis["run_id"], kpis["plan_version"]), (45.0, sufixo, v["plan_version"]))
        self.assertEqual(run["publicacao"]["tabelas"], {"por_pedido": 1, "por_viagem": 1, "kpis": 1})
        self.assertEqual(self.bq.auditoria[0]["run_id"], sufixo)
        # Repetir a promoção de uma execução já promovida não publica de novo.
        self.op.acao("promover", v)
        self.assertEqual(len(self.bq.auditoria), 1)

    def test_divergencia_de_linhas_nao_promove_e_permite_repetir(self):
        v = self.autorizar()
        self.bq.linhas_perdidas = 1
        with self.assertRaisesRegex(ErroOperador, "linhas no BigQuery"):
            self.op.acao("promover", v)
        self.assertEqual(self.op.estado()["run"]["state"], "entrega_autorizada")
        self.assertEqual(self.bq.views, {})
        self.bq.linhas_perdidas = 0
        self.assertEqual(self.op.acao("promover", v)["run"]["state"], "promovida")

    def test_nao_sobrescreve_tabela_existente_com_o_nome_da_view(self):
        v = self.autorizar()
        self.bq.tabelas[f"{DATASET}.kpis"] = object()
        with self.assertRaisesRegex(ErroOperador, "já existe como tabela"):
            self.op.acao("promover", v)
        self.assertEqual(self.op.estado()["run"]["state"], "entrega_autorizada")

    def test_so_publica_bytes_selados_no_manifesto(self):
        v = self.autorizar()
        self.op.acao("promover", v)
        pasta = self.op.raiz / "entregas" / "painel-demo" / v["run_id"]
        self.assertEqual([t[0] for t in tabelas_do_pacote(pasta, v["run_id"], v["plan_version"])],
                         ["por_pedido", "por_viagem", "kpis"])
        (pasta / "dados" / "por_pedido.csv").write_text("id,valor\n1,999\n")
        with self.assertRaisesRegex(ErroPublicacao, "difere do manifesto"):
            tabelas_do_pacote(pasta, v["run_id"], v["plan_version"])

    def test_sem_bigquery_o_destino_continua_sendo_a_pasta(self):
        self.op.bigquery = None
        self.assertEqual(self.importar()["plan"]["destination_target"], {"tipo": "pasta", "nome": "painel-demo"})
        v = self.autorizar()
        run = self.op.acao("promover", v)["run"]
        self.assertEqual((run["state"], run["publicacao"]), ("promovida", None))
        self.assertEqual(self.bq.tabelas, {})

    def test_link_do_looker_liga_as_views_estaveis(self):
        from urllib.parse import parse_qs, urlsplit

        url = urlsplit(CFG.link_looker())
        q = {k: v[0] for k, v in parse_qs(url.query).items()}
        self.assertEqual((url.netloc, url.path, q["c.mode"]), ("datastudio.google.com", "/reporting/create", "edit"))
        self.assertEqual({q[f"ds.ds{i}.tableId"] for i in range(3)}, {"kpis", "por_pedido", "por_viagem"})
        self.assertEqual({q[f"ds.ds{i}.datasetId"] for i in range(3)}, {"korda_logistica"})
        self.assertTrue(all(q[f"ds.ds{i}.connector"] == "bigQuery" and q[f"ds.ds{i}.type"] == "TABLE" for i in range(3)))

    def test_modelo_do_looker_copia_o_relatorio_pronto(self):
        from urllib.parse import parse_qs, urlsplit

        env = {"KORDA_BQ_PROJETO": "korda-demo-123", "KORDA_BQ_DATASET": "korda_logistica",
               "KORDA_LOOKER_MODELO": "1a2b3c4d-5e6f-7a8b-9c0d-112233445566"}
        cfg = ConfigBigQuery.de_ambiente(env)
        q = parse_qs(urlsplit(cfg.link_looker()).query)
        self.assertEqual(q["c.reportId"], ["1a2b3c4d-5e6f-7a8b-9c0d-112233445566"])
        self.assertEqual(q["ds.ds0.tableId"], ["kpis"])
        self.assertTrue(cfg.resumo()["looker_modelo"])
        self.assertNotIn("c.reportId", parse_qs(urlsplit(CFG.link_looker()).query))
        with self.assertRaises(ValueError):
            ConfigBigQuery.de_ambiente({**env, "KORDA_LOOKER_MODELO": "https://x/y"})

    def test_configuracao_do_ambiente(self):
        self.assertIsNone(ConfigBigQuery.de_ambiente({}))
        cfg = ConfigBigQuery.de_ambiente({"KORDA_BQ_PROJETO": "korda-demo-123", "KORDA_BQ_DATASET": "korda_logistica"})
        self.assertEqual((cfg.local, cfg.resumo()["tipo"]), ("US", "bigquery"))
        for env in ({"KORDA_BQ_PROJETO": "Korda Demo", "KORDA_BQ_DATASET": "x"},
                    {"KORDA_BQ_PROJETO": "korda-demo-123", "KORDA_BQ_DATASET": "com-hifen"}):
            with self.assertRaises(ValueError):
                ConfigBigQuery.de_ambiente(env)


if __name__ == "__main__":
    unittest.main()
