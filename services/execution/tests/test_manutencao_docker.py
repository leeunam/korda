"""Manutenção ponta a ponta no replay sintético da 01_demo (Docker). Nenhum provedor de IA é chamado.

Entrega aprovada até 2026-09-29; o dia novo é 2026-09-30, o último do catálogo, com um evento:

1. a data realizada das entregas muda de nome: `formato` -> versão nova com a troca, aprovação 1
   herdada, build com o executor falso e os testes protegidos; os KPIs batem com o gabarito do
   período inteiro (o avaliador lê `evaluation/golden/`, o worker não);
2. o TMS atrasa: `atraso` -> a janela fica em 2026-09-29, sem versão nova;
3. o ERP ganha `erp_ocorrencias`: `significado` -> pergunta aguardando aprovação de envio.
"""

import json
import os
import sys
import tempfile
import unittest
from pathlib import Path

from korda_execution.harness.cliente_chat import ClienteChatFalso, RespostaChat
from korda_execution.sandbox import IMAGEM_PADRAO, docker_disponivel, imagem_existe
from services.execution.tests.test_worker import FALSO, escrever, modelos_de_referencia, planejar_com_cliente_falso

REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO / "infra/sistemas-simulados"))
from korda_simulados.controle import imagens_disponiveis

PRONTO = docker_disponivel() and imagem_existe(IMAGEM_PADRAO) and imagens_disponiveis()
if not PRONTO and os.environ.get("KORDA_EXIGIR_DOCKER") == "1":
    raise RuntimeError("O teste de manutenção exige Docker, as imagens da sandbox e dos simuladores e Postgres")

ENTREGUE, DIA_NOVO = "2026-09-29", "2026-09-30"


def ler_json(p):
    return json.loads(p.read_text(encoding="utf-8"))


@unittest.skipUnless(PRONTO, "Docker, sandbox ou sistemas simulados indisponíveis")
class TestManutencaoDocker(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from data.synthetic.generator.generate import generate
        pasta = tempfile.TemporaryDirectory(prefix="korda-manutencao-")
        cls.addClassCleanup(pasta.cleanup)
        generate("01_demo", output_root=Path(pasta.name))
        cls.fontes = Path(pasta.name) / "01_demo"
        cls.contexto = ler_json(REPO / "packages/contracts/context/v0.1.0/examples/02_rateio_confirmado.json")
        cls.proposta = ler_json(REPO / "packages/contracts/ingestion_plan/v0.1.0/examples/01_demo.json")

    def setUp(self):
        from korda_execution.aprovacoes import Registro
        from services.planning.korda_planning import gerar_plano

        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.raiz = Path(tmp.name)
        self.registro = Registro(self.raiz / "controle")
        plano = gerar_plano(self.contexto, destino="pasta-demo", custo_estimado_centavos=0, nivel_ingestao="n1",
                            janela_ingestao={"kind": "simulated_as_of", "as_of": ENTREGUE},
                            proposta_ingestao=self.proposta)
        pronto = planejar_com_cliente_falso(plano, self.contexto, self.raiz)
        self.plano = ler_json(Path(pronto["pasta"]) / "plano.json")
        self.registro.registrar(self.plano)
        self.registro.decidir_plano(self.plano["project_id"], self.plano["plan_version"], "Revisor fictício", True)

    def verificar(self, **eventos):
        from korda_execution import manutencao
        return manutencao.verificar(self.registro, self.plano["project_id"], raiz=self.raiz, fontes=self.fontes,
                                    dia_novo=DIA_NOVO, eventos_replay=eventos)

    def test_coluna_renomeada_e_corrigida_e_bate_com_o_gabarito(self):
        from evaluation.worker.avaliador import avaliar
        from korda_execution import manutencao, worker

        diag = self.verificar(mudanca=DIA_NOVO)
        self.assertEqual([(a["classe"], a["tipo"]) for a in diag["achados"]], [("formato", "coluna_renomeada")])
        self.assertEqual(diag["aliases"], {"tms/tms_entregas": {"dt_baixa": ["dt_baixa_v2"]}})
        self.assertEqual((diag["acao"], diag["corte"], diag["perguntas"]), ("nova_versao", DIA_NOVO, []))
        perfil = diag["achados"][0]["evidencia"]["perfil_novo"]
        self.assertGreater(perfil["n"], 0)
        self.assertNotIn("valores", json.dumps(diag))  # só contagens de formato

        cliente = ClienteChatFalso([escrever(modelos_de_referencia()), RespostaChat.texto("Concluído.", tokens=(0, 0))])

        def executar(*a, **kw):
            return worker.executar(*a, **{**kw, "cfg": FALSO, "cliente_llm": cliente})

        r = manutencao.aplicar(self.registro, self.raiz, diag["id"], fontes=self.fontes, executar=executar)
        self.assertTrue(r["plano"]["aprovacao_herdada"])
        run = r["run"]
        self.assertEqual(run["state"], "aguardando_aprovacao_entrega")  # a aprovação 2 continua humana
        revisao = self.raiz / "revisao" / run["run_id"]
        ingestao = ler_json(revisao / "ingestao.json")
        self.assertEqual([c["resultado"] for c in ingestao["cargas"]], ["carga", "carga"])
        laudo = avaliar(revisao / "resultados", "01_demo")
        self.assertTrue(laudo["aprovado"], laudo)

    def test_fonte_atrasada_segura_a_janela(self):
        diag = self.verificar(atrasar=["tms"])
        self.assertEqual([(a["classe"], a["objeto"]) for a in diag["achados"]], [("atraso", "tms")])
        self.assertEqual((diag["acao"], diag["corte"]), ("aguardar_dados", ENTREGUE))
        self.assertEqual(diag["ultimo_dia_por_fonte"]["cte"], DIA_NOVO)

    def test_fonte_nova_vira_pergunta_aguardando_envio(self):
        diag = self.verificar(nova_tabela=DIA_NOVO)
        self.assertEqual([(a["classe"], a["objeto"]) for a in diag["achados"]],
                         [("significado", "erp/erp_ocorrencias")])
        self.assertEqual(diag["acao"], "nova_versao")  # a fonte nova não trava a janela
        pendentes = self.registro.perguntas(self.plano["project_id"], "aguardando_aprovacao_envio")
        self.assertEqual([p["pergunta"]["key"] for p in pendentes], ["erp/erp_ocorrencias"])
        eventos = [json.loads(l)["type"] for l in
                   (self.raiz / "manutencao" / diag["id"] / "eventos.jsonl").read_text().splitlines()]
        self.assertEqual(eventos, ["maintenance_started", "change_detected", "question_queued",
                                   "maintenance_diagnosed"])


if __name__ == "__main__":
    unittest.main()
