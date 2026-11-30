"""Ponte da entrevista usando SQLite real, transporte HTTP em memória e executor sintético."""
import copy
import hashlib
import io
import json
import tempfile
import threading
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch
from zipfile import ZipFile

from services.planning.korda_planning import gerar_plano
from services.planning.tests.test_ponte_contexto import entrevista_completa
from korda_execution.aprovacoes import ErroAprovacao
from korda_execution.artefatos import inventario
from korda_execution.harness.cliente_chat import ClienteChatFalso, RespostaChat
from korda_execution.harness.config import ConfigHarness
from korda_execution.operador import ErroOperador, FonteEntrevista, Operador
from korda_execution.worker import FalhaExecucao
from korda_execution.operador_http import Handler


class SocketMemoria:
    def __init__(self, pedido):
        self.entrada = io.BytesIO(pedido)
        self.saida = bytearray()

    def makefile(self, *args):
        return self.entrada

    def sendall(self, dados):
        self.saida.extend(dados)

    def settimeout(self, timeout):
        pass


class BaseOperador(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.raiz = Path(temp.name)
        self.doc = entrevista_completa()
        self.projeto = self.doc["project_id"] = "entrevista-01"
        self.exports = self.raiz / "exports"
        (self.exports / self.projeto).mkdir(parents=True)
        self.gravar(self.doc)
        self.chamadas = 0
        self.executor = "roteirizado"
        self.abrir = threading.Event()
        self.abrir.set()
        self.falhar = False
        self.fonte = FonteEntrevista(exports=self.exports)
        self.op = Operador(self.projeto, raiz=self.raiz / "runs", fontes=self.raiz / "fontes",
                           fonte=self.fonte, executar_run=self.executar)
        self.addCleanup(self.op.fechar)
        self.addCleanup(self.abrir.set)

    def gravar(self, doc):
        path = self.exports / self.projeto / f"{doc['revision']}.json"
        path.write_text(json.dumps(doc))
        return path

    def executar(self, registro, plano, run_id, *, raiz, fontes, cfg, cliente_llm=None):
        registro.iniciar(plano["project_id"], plano["plan_version"], run_id)
        self.chamadas += 1
        assert cfg.executor == self.executor and not cfg.permitir_llm_real and not cfg.chave_api
        if self.falhar or not self.abrir.wait(timeout=3):
            raise RuntimeError("falha no executor de teste")
        pasta = raiz / "revisao" / run_id
        saida = pasta / "resultados"
        saida.mkdir(parents=True)
        with (pasta / "eventos.jsonl").open("w") as eventos:
            for evento in ({"step": "construcao", "type": "file_written", "message": "models/prata_ctes.sql",
                            "attempt": 1, "ts": "2026-11-28T10:00:00.000Z",
                            "dados": {"caminho": "models/prata_ctes.sql", "bytes": 120, "perfil": {"grande": 1}}},
                           "linha corrompida",
                           {"step": "modelos", "type": "test_passed", "message": "build ok", "attempt": 2,
                            "ts": "2026-11-28T10:01:00.000Z", "dados": {"erro": "x" * 5000}}):
                eventos.write((evento if isinstance(evento, str) else json.dumps(evento)) + "\n")
        (pasta / "medicao.json").write_text(json.dumps({"executor": cfg.executor, "synthetic": True, "tentativas": 1,
                                                        "tokens_entrada": 10, "por_tentativa": [{"segredo": 1}]}))
        (saida / "kpis.json").write_text(json.dumps({"kpis": {"custo_frete_por_entrega": 10, "otif_pct": 45, "ocupacao_pct": 60}}))
        for nome in ("por_pedido.csv", "por_viagem.csv"):
            (saida / nome).write_text("id,valor\n1,45\n")
        manifesto = {"arquivos": {p.name: {"bytes": p.stat().st_size, "sha256": hashlib.sha256(p.read_bytes()).hexdigest()}
                                  for p in saida.iterdir()}}
        registro.finalizar(run_id, aprovado=True, manifesto=manifesto)
        # Pacote mínimo no formato do entrega.py: dados aprovados e manifesto.json selado.
        pacote = pasta / "entrega"
        (pacote / "dados").mkdir(parents=True)
        for arquivo in saida.iterdir():
            (pacote / "dados" / arquivo.name).write_bytes(arquivo.read_bytes())
        (pacote / "entrega.json").write_text('{"sintetico": true}')
        selado = {"run_id": run_id, "arquivos": inventario(pacote), "aprovado": manifesto}
        (pacote / "manifesto.json").write_text(json.dumps(selado))

    def importar(self):
        atual = self.op.fonte_atual()
        return self.op.acao("importar", {"revision": atual["revision"], "context_sha256": atual["sha256"]})

    def aprovar(self):
        versao = self.importar()["plan"]["plan_version"]
        self.op.acao("decidir-plano", {"plan_version": versao, "pessoa": "Revisora", "aprovar": True})
        return {"plan_version": versao}

    def aguardar(self):
        self.op.pool.submit(lambda: None).result(timeout=8)

    def http(self, metodo, caminho, *, corpo=b"", autenticado=True):
        cab = b"Authorization: Bearer token\r\n" if autenticado else b""
        req = (f"{metodo} /v1/projetos/{self.projeto}{caminho} HTTP/1.0\r\n".encode() + cab +
               f"Content-Length: {len(corpo)}\r\nContent-Type: application/json\r\n\r\n".encode() + corpo)
        sock = SocketMemoria(req)
        Handler(sock, ("127.0.0.1", 1), SimpleNamespace(operador=self.op, token=b"token"))
        headers, resultado = bytes(sock.saida).split(b"\r\n\r\n")
        return int(headers.split()[1]), json.loads(resultado)


class TestOperadorHTTP(BaseOperador):

    def test_execucao_idempotente_gates_reais_download_integro(self):
        v = {"plan_version": self.importar()["plan"]["plan_version"]}
        with self.assertRaises(ErroOperador):
            self.op.acao("executar", v)
        self.assertEqual(self.aprovar(), v)
        self.abrir.clear()
        run = self.op.acao("executar", v)["run"]["run_id"]
        self.assertEqual(self.op.acao("executar", v)["run"]["run_id"], run)
        self.abrir.set()
        self.aguardar()
        self.assertEqual(self.chamadas, 1)
        resultado = self.op.estado()["run"]
        self.assertEqual(resultado["state"], "aguardando_aprovacao_entrega")
        self.assertEqual(resultado["kpis"]["otif_pct"], 45)
        self.assertIsNone(resultado["avaliacao"])  # sem gabarito no fluxo
        self.assertEqual(resultado["arquivos"], [])
        v = {**v, "run_id": run}
        with self.assertRaises(ErroAprovacao):
            self.op.acao("promover", v)
        with self.assertRaises(ErroOperador):
            self.op.baixar(run, "kpis.json")
        self.op.acao("decidir-entrega", {**v, "pessoa": "Revisor 2", "aprovar": True})
        entrega = self.op.acao("promover", v)["run"]
        self.assertEqual(entrega["state"], "promovida")
        self.assertEqual(self.op.acao("promover", v)["run"], entrega)
        self.assertIn("pacote.zip", entrega["arquivos"])
        with ZipFile(io.BytesIO(self.op.baixar(run, "pacote.zip"))) as pacote:
            self.assertEqual(json.loads(pacote.read("dados/kpis.json"))["kpis"]["otif_pct"], 45)
            self.assertIn("manifesto.json", pacote.namelist())
        self.assertEqual(json.loads(self.op.baixar(run, "kpis.json"))["kpis"]["otif_pct"], 45)
        publicado = self.op.raiz / "entregas" / "painel-demo" / run / "dados" / "kpis.json"
        publicado.write_bytes(b"alterado")
        with self.assertRaises(ErroOperador):
            self.op.baixar(run, "pacote.zip")

    def test_pendencia_de_implementacao_preserva_regra_e_invalida_run(self):
        v = self.aprovar()
        run = self.op.acao("executar", v)["run"]["run_id"]
        self.aguardar()
        nova = copy.deepcopy(self.doc)
        nova["revision"] += 1
        nova["claims"][0]["value"] = "volume"
        self.gravar(nova)
        estado = self.importar()
        self.assertIsNone(estado["plan"])
        self.assertEqual(estado["source"]["estado"], "pendente")
        self.assertEqual(estado["source"]["regras"]["rateio_cte"]["value"], "volume")
        self.assertIn("Implementação", estado["source"]["pendencias"][0]["pergunta"])
        self.assertEqual(self.op.registro.consultar(run)["state"], "invalidada")
        with self.assertRaises(ErroAprovacao):
            self.op.registro.decidir_plano(self.projeto, v["plan_version"], "Operadora CLI", True)
        with self.assertRaises(ErroAprovacao):
            alternativo = gerar_plano(self.doc, dataset="01_demo", destino="outro", custo_estimado_centavos=0)
            self.op.registro.registrar(alternativo)
        with self.assertRaises(ErroOperador):
            self.op.acao("executar", v)
        anterior = self.op.fonte_atual(nova["revision"] - 1)
        with self.assertRaises(ErroOperador):
            self.op.importar(anterior["revision"], anterior["sha256"])

    def test_repetir_requer_id_de_falha_e_nao_roda_duas_vezes(self):
        v = self.aprovar()
        self.falhar = True
        run = self.op.acao("executar", v)["run"]["run_id"]
        self.aguardar()
        self.assertEqual(self.op.acao("executar", v)["run"]["state"], "falhou")
        self.assertEqual(self.chamadas, 1)
        self.falhar = False
        retry = {**v, "retry_run_id": run}
        novo = self.op.acao("executar", retry)["run"]["run_id"]
        self.assertNotEqual(novo, run)
        self.assertEqual(self.op.acao("executar", retry)["run"]["run_id"], novo)
        self.aguardar()
        self.assertEqual(self.chamadas, 2)

    def test_fonte_rejeita_mudanca_da_revisao_e_identidade_divergente(self):
        p = self.op.fonte_atual()
        with self.assertRaises(ErroOperador):
            self.op.importar(p["revision"], "0" * 64)
        self.importar()
        self.doc["created_at"] = "2026-11-28T10:00:00Z"
        self.gravar(self.doc)
        with self.assertRaises(ErroOperador):
            self.importar()
        for chave, valor in (("project_id", "outro"), ("synthetic", False), ("schema_version", "0.1.0")):
            self.gravar({**self.doc, chave: valor})
            with self.assertRaises(ErroOperador):
                self.op.fonte_atual()

    def test_transporte_autenticacao_revisao_e_corpo(self):
        self.assertEqual(self.http("GET", "", autenticado=False)[0], 401)
        self.assertEqual(self.http("GET", "")[1]["project_id"], self.projeto)
        status, fonte = self.http("GET", "/fonte?revision=2")
        self.assertEqual((status, fonte["estado"]), (200, "pronto"))
        self.assertEqual(self.http("GET", "/fonte?revision=")[0], 400)
        self.assertEqual(self.http("POST", "/importar", corpo=b'{"revision":2,"revision":2}')[0], 400)
        self.assertEqual(self.http("POST", "/importar", corpo=b'{' + b'x' * 18000)[0], 413)
        status, plano = self.http("POST", "/importar", corpo=json.dumps({"context_sha256": fonte["sha256"], "revision": 2}).encode())
        self.assertEqual((status, plano["plan"]["state"]), (200, "aguardando_aprovacao"))
        self.assertEqual(self.http("POST", "/executar", corpo=b'{"plan_version":"outro","fontes":"/tmp"}')[0], 400)
        self.assertEqual(self.http("GET", "/runs/ab/arquivos/registro.sqlite3")[0], 404)

    def test_exportacao_http_consulta_revisao_concreta_sem_redirecionar(self):
        fonte = FonteEntrevista(url="http://localhost:8000", token="apenas-leitura")
        resp = io.BytesIO(json.dumps(self.doc).encode())
        with patch("korda_execution.operador.build_opener") as criar:
            criar.return_value.open.return_value = resp
            self.assertEqual(fonte.ler(self.projeto, 2), self.doc)
            req = criar.return_value.open.call_args.args[0]
            self.assertEqual(req.full_url, "http://localhost:8000/v1/projects/entrevista-01/context/revisions/2/export")
            self.assertEqual(req.get_header("Authorization"), "Bearer apenas-leitura")
        with self.assertRaises(ValueError):
            FonteEntrevista(url="http://example.org", token="apenas-leitura")

    def test_eventos_e_medicao_da_execucao_ativa_sao_compactados(self):
        v = self.aprovar()
        run = self.op.acao("executar", v)["run"]["run_id"]
        self.aguardar()
        status, atividade = self.http("GET", f"/runs/{run}/eventos")
        self.assertEqual(status, 200)
        self.assertEqual([e["type"] for e in atividade["eventos"]], ["file_written", "test_passed"])
        self.assertEqual(atividade["eventos"][0]["dados"], {"caminho": "models/prata_ctes.sql", "bytes": 120})
        self.assertEqual(len(atividade["eventos"][1]["dados"]["erro"]), 300)
        self.assertEqual(atividade["medicao"], {"executor": "roteirizado", "synthetic": True, "tentativas": 1,
                                                "tokens_entrada": 10})
        self.assertEqual(self.http("GET", "/runs/" + "0" * 32 + "/eventos")[0], 404)
        self.assertEqual(self.op.estado()["harness"]["executor"], "roteirizado")
        self.assertFalse(self.op.estado()["harness"]["exige_construcao"])
        self.assertEqual(self.http("POST", "/planejar", corpo=json.dumps(v).encode())[0], 409)


class TestOperadorConstrucaoIA(BaseOperador):
    """Com um executor que usa LLM, a construção planejada pela IA precede a aprovação 1."""

    DOC = "## Modelos\nprata_ctes\n## Regras aplicadas\n…\n## Métricas\n…\n## Testes de aceite\n…\n## Premissas e lacunas\n…"

    def setUp(self):
        super().setUp()
        self.op.fechar()
        self.executor = "falso"
        self.cliente = ClienteChatFalso([])
        self.op = Operador(self.projeto, raiz=self.raiz / "runs-ia", fontes=self.raiz / "fontes", fonte=self.fonte,
                           executar_run=self.executar, cfg=ConfigHarness.de_ambiente({"KORDA_EXECUTOR": "falso"}),
                           cliente_llm=self.cliente)
        self.addCleanup(self.op.fechar)

    def responder(self, pronto, perguntas=()):
        bloco = json.dumps({"pronto_para_construir": pronto, "perguntas": list(perguntas)}, ensure_ascii=False)
        self.cliente.respostas.append(RespostaChat.texto(f"{self.DOC}\n\n```json\n{bloco}\n```\n", tokens=(400, 250)))

    def test_construcao_pela_ia_substitui_o_plano_base_antes_da_aprovacao(self):
        base = self.importar()
        self.assertTrue(base["harness"]["exige_construcao"])
        v = {"plan_version": base["plan"]["plan_version"]}
        self.assertIsNone(base["plan"]["construction"])
        with self.assertRaisesRegex(ErroOperador, "construção"):
            self.op.acao("decidir-plano", {**v, "pessoa": "Revisora", "aprovar": True})
        self.responder(True)
        self.assertEqual(self.op.acao("planejar", v)["plan"]["planning"]["state"], "planejando")
        self.aguardar()
        estado = self.op.estado()
        plano = estado["plan"]
        self.assertNotEqual(plano["plan_version"], v["plan_version"])
        self.assertEqual(plano["construction"]["document"].strip(), self.DOC)
        self.assertTrue(plano["construction"]["synthetic"])
        self.assertEqual(plano["planning"]["state"], "pronto")
        self.assertEqual(plano["planning"]["medicao"]["tokens_saida"], 250)
        self.assertEqual(len(self.cliente.pedidos), 1)
        # A versão base foi substituída e não pode mais ser aprovada; reimportar não a restaura.
        with self.assertRaises(ErroOperador):
            self.op.acao("decidir-plano", {**v, "pessoa": "Revisora", "aprovar": True})
        self.assertEqual(self.importar()["plan"]["plan_version"], plano["plan_version"])
        with self.assertRaises(ErroOperador):
            self.op.acao("planejar", {"plan_version": plano["plan_version"]})
        novo = {"plan_version": plano["plan_version"]}
        self.op.acao("decidir-plano", {**novo, "pessoa": "Revisora", "aprovar": True})
        self.op.acao("executar", novo)
        self.aguardar()
        self.assertEqual(self.chamadas, 1)
        self.assertEqual(self.op.estado()["run"]["state"], "aguardando_aprovacao_entrega")

    def test_perguntas_da_ia_voltam_para_a_descoberta_sem_plano_novo(self):
        v = {"plan_version": self.importar()["plan"]["plan_version"]}
        pergunta = {"pergunta": "O OTIF conta entregas parciais?", "lacuna": "completude",
                    "metricas_afetadas": ["otif_pct"], "motivo": "sem regra no contexto"}
        self.responder(False, [pergunta])
        self.op.acao("planejar", v)
        self.aguardar()
        plano = self.op.estado()["plan"]
        self.assertEqual(plano["plan_version"], v["plan_version"])
        self.assertEqual(plano["planning"]["state"], "perguntas")
        self.assertEqual(plano["planning"]["perguntas"], [pergunta])
        # Sem nova revisão, não repete a chamada paga.
        self.op.acao("planejar", v)
        self.aguardar()
        self.assertEqual(len(self.cliente.pedidos), 1)

    def test_claude_cli_exige_construcao_e_planeja_pelo_login_do_plano(self):
        # Sem a construção, a execução aprovada falharia no worker (construcao.preparar): o painel deve
        # pedir o planejamento antes da aprovação 1, como no chat.
        self.op.fechar()
        cfg = ConfigHarness.de_ambiente({"KORDA_EXECUTOR": "claude_cli", "KORDA_PERMITIR_LLM_REAL": "1"})
        chamadas = []

        def planejar(plano, contexto, *, raiz, cfg, cliente_llm):
            chamadas.append(cfg.executor)
            raise FalhaExecucao("sessão do CLI recusada no teste")

        self.op = Operador(self.projeto, raiz=self.raiz / "runs-cli", fontes=self.raiz / "fontes", fonte=self.fonte,
                           executar_run=self.executar, cfg=cfg, planejar=planejar)
        base = self.importar()
        self.assertTrue(base["harness"]["exige_construcao"])
        self.assertEqual(base["harness"]["cobranca"], "assinatura")
        v = {"plan_version": base["plan"]["plan_version"]}
        with self.assertRaisesRegex(ErroOperador, "construção"):
            self.op.acao("decidir-plano", {**v, "pessoa": "Revisora", "aprovar": True})
        self.op.acao("planejar", v)
        self.aguardar()
        self.assertEqual(chamadas, ["claude_cli"])
        self.assertEqual(self.op.estado()["plan"]["planning"]["state"], "falhou")

    def test_falha_do_planejamento_fica_visivel_e_pode_ser_repetida(self):
        v = {"plan_version": self.importar()["plan"]["plan_version"]}
        self.cliente.respostas.append(RespostaChat.texto(self.DOC, tokens=(10, 10)))  # sem bloco de decisão
        self.op.acao("planejar", v)
        self.aguardar()
        planejamento = self.op.estado()["plan"]["planning"]
        self.assertEqual(planejamento["state"], "falhou")
        self.assertIn("decisão", planejamento["erro"])
        self.responder(True)
        self.op.acao("planejar", v)
        self.aguardar()
        self.assertEqual(self.op.estado()["plan"]["planning"]["state"], "pronto")
