"""Manutenção em replay sintético: classificação em código, guarda de regras e perguntas.

Sem Docker e sem LLM: as coletas (estado, escalonamento, inventário) são escritas à mão, no
formato que a ingestão N1 de referência grava.
"""

import copy
import json
import sys
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

P3 = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(P3))
from korda_execution import manutencao
from korda_execution.aprovacoes import ErroAprovacao, Registro, regras_iguais
from korda_planning import anexar_construcao, gerar_plano, versao_de_manutencao

RAIZ = P3.parents[1]
CONTEXTO = RAIZ / "packages/contracts/context/v0.1.0/examples/02_rateio_confirmado.json"
PROPOSTA = RAIZ / "packages/contracts/ingestion_plan/v0.1.0/examples/01_demo.json"

DATA_MISTA = {"n": 200, "nulos": 10, "classes": {"data_br_curta": 60, "data_hora_br": 60, "data_hora_iso": 70}}


def plano_n1(as_of="2026-09-29", construcao=False):
    contexto = json.loads(CONTEXTO.read_text(encoding="utf-8"))
    proposta = json.loads(PROPOSTA.read_text(encoding="utf-8"))
    plano = gerar_plano(contexto, destino="artefato-demo", custo_estimado_centavos=0, nivel_ingestao="n1",
                        proposta_ingestao=proposta, janela_ingestao={"kind": "simulated_as_of", "as_of": as_of})
    if construcao:
        plano = anexar_construcao(plano, {"document": "# Construção\n\nModelos e testes.", "model": "falso",
                                          "synthetic": True})
    return plano


def estado(tms="2026-09-30", cte="2026-09-30"):
    return {"marcas": {"tms_entregas": f"{tms}T23:00:00-03:00", "tms_viagens": f"{tms}T23:00:00-03:00"},
            "arquivos_cte": [f"2026-09-28/a.xml", f"{cte}/b.xml"], "esquemas": {}}


def renomeacao(perfil_novo=None, novas=("dt_baixa_v2",), ausentes=("dt_baixa",)):
    novo = perfil_novo or {"n": 20, "nulos": 1, "classes": {"data_br_curta": 7, "data_hora_iso": 12}}
    return {"motivo": "mudanca_de_esquema", "fonte": "tms", "objeto": "tms/tms_entregas",
            "novas": list(novas), "ausentes": list(ausentes),
            "perfis": {"novas": {c: novo for c in novas}, "ausentes": {c: DATA_MISTA for c in ausentes}}}


class TestDiagnostico(unittest.TestCase):
    def setUp(self):
        self.plano = plano_n1()

    def diag(self, **coleta):
        coleta.setdefault("estado", estado())
        return manutencao.diagnosticar(self.plano, coleta, coleta.pop("relogio", "2026-09-30"), "man-teste")

    def classes(self, d):
        return [(a["classe"], a["tipo"]) for a in d["achados"]]

    def test_sem_mudanca_avanca_a_janela(self):
        d = self.diag()
        self.assertEqual((d["achados"], d["corte"], d["acao"], d["perguntas"]), ([], "2026-09-30", "nova_versao", []))

    def test_coluna_renomeada_com_mesmo_formato_e_formato(self):
        d = self.diag(estado=estado(tms="2026-09-29"), escalonamentos=[renomeacao()])
        self.assertEqual(self.classes(d), [("formato", "coluna_renomeada")])
        self.assertEqual(d["aliases"], {"tms/tms_entregas": {"dt_baixa": ["dt_baixa_v2"]}})
        # O TMS parado pela mudança de esquema não conta como atraso nem segura o corte.
        self.assertEqual((d["corte"], d["acao"]), ("2026-09-30", "nova_versao"))
        self.assertEqual(d["achados"][0]["metricas_afetadas"], ["custo_frete_por_entrega", "ocupacao_pct", "otif_pct"])

    def test_formato_de_valor_diferente_vira_pergunta_bloqueante(self):
        numero = {"n": 20, "nulos": 0, "classes": {"decimal": 20}}
        d = self.diag(escalonamentos=[renomeacao(perfil_novo=numero)])
        self.assertEqual(self.classes(d), [("significado", "formato_diferente")])
        self.assertEqual((d["acao"], d["aliases"]), ("aguardar_resposta", {}))
        self.assertTrue(d["perguntas"][0]["blocking"])

    def test_nulos_demais_tambem_nao_e_renomeacao(self):
        quase_vazio = {"n": 20, "nulos": 18, "classes": {"data_hora_iso": 2}}
        self.assertEqual(self.classes(self.diag(escalonamentos=[renomeacao(perfil_novo=quase_vazio)])),
                         [("significado", "formato_diferente")])

    def test_par_ambiguo_vira_pergunta(self):
        d = self.diag(escalonamentos=[renomeacao(novas=("a_v2", "b_v2"), ausentes=("dt_baixa", "st_ent"))])
        self.assertEqual(self.classes(d), [("significado", "colunas_sem_par")])
        self.assertEqual(d["acao"], "aguardar_resposta")

    def test_coluna_nova_sem_par_vira_pergunta(self):
        d = self.diag(escalonamentos=[renomeacao(novas=("cd_motorista",), ausentes=())])
        self.assertEqual(self.classes(d), [("significado", "colunas_sem_par")])

    def test_fonte_nova_pergunta_sem_bloquear_a_janela(self):
        inventario = {"carga_tentada": 2, "erp": {"erp_clientes": ["cd_cli"], "erp_pedidos": ["cd_ped"],
                                                  "erp_ocorrencias": ["cd_ocorr", "cd_ped", "tp_ocorr", "dt_ocorr"]}}
        d = self.diag(inventario=inventario)
        self.assertEqual(self.classes(d), [("significado", "fonte_nova")])
        self.assertEqual(d["acao"], "nova_versao")  # a entrega segue; a fonte nova fica de fora
        p = d["perguntas"][0]
        self.assertEqual((p["id"], p["topic"], p["key"], p["blocking"]),
                         ("man-teste-p1", "fonte_nova", "erp/erp_ocorrencias", False))
        self.assertIn("erp_ocorrencias", p["question"])
        self.assertTrue(p["synthetic"])

    def test_fonte_atrasada_segura_a_janela_no_corte(self):
        d = self.diag(estado=estado(tms="2026-09-29"))
        self.assertEqual(self.classes(d), [("atraso", "fonte_atrasada")])
        self.assertEqual((d["corte"], d["acao"]), ("2026-09-29", "aguardar_dados"))
        self.assertEqual(d["achados"][0]["ultimo_dia"], "2026-09-29")

    def test_atraso_de_dois_dias_com_relogio_a_frente_avanca_so_ate_o_corte(self):
        d = self.diag(estado=estado(tms="2026-10-01", cte="2026-10-02"), relogio="2026-10-02")
        self.assertEqual((d["corte"], d["acao"]), ("2026-10-01", "nova_versao"))

    def test_nota_de_construcao_descreve_o_que_mudou(self):
        nota = manutencao.nota_de_manutencao(self.diag(estado=estado(tms="2026-09-29"),
                                                       escalonamentos=[renomeacao()]))
        self.assertIn("dt_baixa passou a chegar como dt_baixa_v2", nota)
        self.assertIn("regras, métricas e testes de aceite não mudaram", nota)


class TestVersaoERegras(unittest.TestCase):
    def setUp(self):
        self.plano = plano_n1(construcao=True)

    def nova(self, **kw):
        kw.setdefault("as_of", "2026-09-30")
        return versao_de_manutencao(self.plano, **kw)

    def test_janela_e_renomeacao_nao_mudam_regras(self):
        novo = self.nova(aliases={"tms/tms_entregas": {"dt_baixa": ["dt_baixa_v2"]}}, nota="## Manutenção x")
        self.assertNotEqual(novo["plan_version"], self.plano["plan_version"])
        self.assertEqual(novo["ingestion"]["window"]["as_of"], "2026-09-30")
        self.assertIn("2026-09-30", novo["period"])
        self.assertTrue(novo["construction"]["document"].endswith("## Manutenção x\n"))
        self.assertEqual(regras_iguais(self.plano, novo), [])

    def test_regra_mudada_aparece_como_diferenca(self):
        novo = self.nova()
        outro = copy.deepcopy(novo)
        outro["metrics"]["otif_pct"]["formula"] = "outra"
        self.assertEqual(regras_iguais(self.plano, outro), ["campo metrics"])
        outro = copy.deepcopy(novo)
        outro["construction"]["document"] = "reescrito"
        self.assertIn("documento de construção (além de nota no fim)", regras_iguais(self.plano, outro))
        outro = copy.deepcopy(novo)
        outro["ingestion"]["window"]["as_of"] = "2026-09-01"
        self.assertIn("janela da ingestão recuou", regras_iguais(self.plano, outro))
        outro = copy.deepcopy(novo)
        outro["ingestion"]["proposal"]["sources"][0]["frequency"] = "sob_demanda"
        self.assertIn("proposta de ingestão (além de renomeações)", regras_iguais(self.plano, outro))

    def test_objeto_desconhecido_e_janela_cheia_sao_recusados(self):
        with self.assertRaises(ValueError):
            self.nova(aliases={"tms/inexistente": {"x": ["y"]}})
        contexto = json.loads(CONTEXTO.read_text(encoding="utf-8"))
        cheio = gerar_plano(contexto, destino="artefato-demo", custo_estimado_centavos=0)
        with self.assertRaises(ValueError):
            versao_de_manutencao(cheio, as_of="2026-09-30")


class TestRegistroManutencao(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.raiz = Path(tmp.name)
        self.reg = Registro(self.raiz)
        self.plano = plano_n1(construcao=True)
        self.reg.registrar(self.plano)
        self.reg.decidir_plano(self.plano["project_id"], self.plano["plan_version"], "Pessoa revisora", True)

    def test_regras_iguais_herdam_a_aprovacao_1_mas_nao_a_2(self):
        novo = versao_de_manutencao(self.plano, as_of="2026-09-30", nota="## Manutenção")
        resumo = self.reg.registrar_manutencao(novo, self.plano["plan_version"], "man-um")
        self.assertTrue(resumo["aprovacao_herdada"])
        self.assertEqual(resumo["state"], "plano_aprovado")
        run = self.reg.iniciar(novo["project_id"], novo["plan_version"], "run-manut")
        eventos = [e["event"] for e in run["history"]]
        self.assertIn("aprovacao_herdada_manutencao", eventos)
        self.assertIn("versao_de_manutencao:man-um", eventos)
        self.reg.finalizar("run-manut", aprovado=True, manifesto={"a": "b"})
        with self.assertRaises(ErroAprovacao):  # sem a segunda aprovação humana, nada é promovido
            self.reg.autorizar_destino("run-manut", "artefato-demo")

    def test_so_parte_da_versao_aprovada_e_ativa(self):
        novo = versao_de_manutencao(self.plano, as_of="2026-09-30")
        self.reg.registrar_manutencao(novo, self.plano["plan_version"], "man-um")
        outro = versao_de_manutencao(self.plano, as_of="2026-10-01")
        with self.assertRaises(ErroAprovacao):  # a origem já não é a versão ativa
            self.reg.registrar_manutencao(outro, self.plano["plan_version"], "man-dois")

    def test_versao_nao_aprovada_nao_herda(self):
        novo = versao_de_manutencao(self.plano, as_of="2026-09-30")
        self.reg.registrar(novo)  # ativa, mas sem decisão humana
        seguinte = versao_de_manutencao(novo, as_of="2026-10-01")
        with self.assertRaises(ErroAprovacao):
            self.reg.registrar_manutencao(seguinte, novo["plan_version"], "man-tres")

    def test_perguntas_ficam_aguardando_aprovacao_de_envio(self):
        p = {"id": "man-um-p1", "topic": "fonte_nova", "key": "erp/erp_ocorrencias", "question": "?",
             "blocking": False, "affected_metrics": [], "responsible_role": "operacao", "synthetic": True}
        args = (self.plano["project_id"], self.plano["plan_version"], "man-um", [p])
        self.reg.registrar_perguntas(*args)
        self.reg.registrar_perguntas(*args)  # idempotente
        pendentes = self.reg.perguntas(self.plano["project_id"], "aguardando_aprovacao_envio")
        self.assertEqual([x["id"] for x in pendentes], ["man-um-p1"])
        with self.assertRaises(ErroAprovacao):
            self.reg.decidir_pergunta("man-um-p1", " ", True)
        decidida = self.reg.decidir_pergunta("man-um-p1", "Pessoa revisora", True)
        self.assertEqual((decidida["estado"], decidida["decidida_por"]), ("aprovada_para_envio", "Pessoa revisora"))
        with self.assertRaises(ErroAprovacao):
            self.reg.decidir_pergunta("man-um-p1", "Pessoa revisora", False)


class TestAplicar(unittest.TestCase):
    """`aplicar` com worker falso: versão nova, aprovação herdada e execução com o replay."""

    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.raiz = Path(tmp.name)
        self.reg = Registro(self.raiz / "controle")
        self.plano = plano_n1(construcao=True)
        self.reg.registrar(self.plano)
        self.reg.decidir_plano(self.plano["project_id"], self.plano["plan_version"], "Pessoa revisora", True)

    def gravar(self, diag):
        pasta = self.raiz / "manutencao" / diag["id"]
        pasta.mkdir(parents=True)
        (pasta / "diagnostico.json").write_text(json.dumps(diag), encoding="utf-8")

    def test_formato_gera_versao_com_troca_e_executa_com_o_mesmo_replay(self):
        coleta = {"estado": estado(tms="2026-09-29"), "escalonamentos": [renomeacao()]}
        diag = manutencao.diagnosticar(self.plano, coleta, "2026-09-30", "man-um")
        diag["eventos_replay"] = {"base": "2026-09-29", "mudanca": "2026-09-30"}
        self.gravar(diag)
        chamadas = []

        def worker_falso(registro, plano, run_id, **kw):
            chamadas.append((plano, kw))
            registro.iniciar(plano["project_id"], plano["plan_version"], run_id)
            return registro.finalizar(run_id, aprovado=True, manifesto={"x": "y"})

        r = manutencao.aplicar(self.reg, self.raiz, "man-um", fontes=self.raiz, executar=worker_falso)
        plano, kw = chamadas[0]
        self.assertEqual(r["run"]["state"], "aguardando_aprovacao_entrega")
        self.assertTrue(r["plano"]["aprovacao_herdada"])
        entregas = next(o for f in plano["ingestion"]["proposal"]["sources"] for o in f["objects"]
                        if o["name"] == "tms_entregas")
        self.assertEqual(entregas["column_aliases"], {"dt_baixa": ["dt_baixa_v2"]})
        self.assertEqual(kw["eventos_replay"], {"base": "2026-09-29", "mudanca": "2026-09-30"})
        self.assertTrue(kw["permitir_janela_parcial"])
        tipos = [json.loads(l)["type"] for l in
                 (self.raiz / "manutencao/man-um/eventos.jsonl").read_text().splitlines()]
        self.assertEqual(tipos, ["maintenance_replanned", "approval_inherited", "maintenance_built"])

    def test_pergunta_bloqueante_nao_gera_versao(self):
        coleta = {"estado": estado(), "escalonamentos": [renomeacao(novas=("a",), ausentes=())]}
        diag = manutencao.diagnosticar(self.plano, coleta, "2026-09-30", "man-dois")
        diag["eventos_replay"] = {"base": "2026-09-29"}
        self.gravar(diag)
        with self.assertRaisesRegex(manutencao.ErroManutencao, "aguardar_resposta"):
            manutencao.aplicar(self.reg, self.raiz, "man-dois", fontes=self.raiz, executar=self.fail)


if __name__ == "__main__":
    unittest.main()
