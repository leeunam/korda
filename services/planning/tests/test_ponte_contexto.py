"""Fronteira entre o contrato da entrevista e o plano logístico."""
import copy
import json
import sys
import tempfile
import unittest
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(RAIZ / "services/planning"))
from korda_planning import ContextoPendente, gerar_plano, preparar_contexto, validar_plano
from korda_planning.demo import entrevista_completa, exportar


def exemplo(versao, nome):
    return json.loads((RAIZ / f"packages/contracts/context/v{versao}/examples/{nome}.json").read_text())


class Ponte(unittest.TestCase):
    def test_quatro_revisoes_publicadas_e_papel(self):
        inicial = preparar_contexto(exemplo("0.2.0", "01_initial"))
        self.assertEqual(inicial["revision"], 0)
        self.assertIsNone(inicial["contexto_planejamento"])
        bloqueado = preparar_contexto(exemplo("0.2.0", "02_blocked"))
        self.assertEqual(bloqueado["regras"]["rateio_cte"]["status"], "a_confirmar")
        doc = exemplo("0.2.0", "03_confirmed")
        parcial = preparar_contexto(doc)
        self.assertEqual((parcial["estado"], parcial["regras"]["rateio_cte"]["value"]), ("pendente", "peso"))
        self.assertEqual(parcial["regras"]["rateio_cte"]["confirmed_by"],
                         {"name": "financeiro-sintetico", "role": "financeiro"})
        self.assertEqual(set(parcial["regras"]["rateio_cte"]["evidence_ids"]), {e["id"] for e in doc["evidence"]})
        self.assertTrue({"completo", "freight_link", "timezone"} <= {p["campo"] for p in parcial["pendencias"]})
        self.assertEqual(parcial["lacunas"], doc["gaps"])
        with self.assertRaises(ContextoPendente) as erro:
            gerar_plano(doc, dataset="01_demo")
        self.assertEqual(erro.exception.diagnostico, parcial)
        conflito = preparar_contexto(exemplo("0.2.0", "04_conflict"))
        self.assertEqual(conflito["regras"]["rateio_cte"]["status"], "em_conflito")
        self.assertIsNone(conflito["regras"]["rateio_cte"]["value"])

    def test_plano_preserva_revisao_turnos_papeis_e_identidade_da_transcricao(self):
        doc = entrevista_completa()
        ev = doc["evidence"][0]
        ev.update(kind="audio_transcript", transcription_version=2, source_id="audio-sintetico")
        copia = copy.deepcopy(doc)
        dig = preparar_contexto(doc)
        self.assertEqual(dig["estado"], "pronto")
        proj = dig["contexto_planejamento"]
        self.assertEqual(proj["context_id"], "whatsapp:" + doc["project_id"])
        self.assertEqual(proj["last_processed_turn_id"], doc["processed_input_ids"][-1])
        self.assertEqual(proj["revision"], doc["revision"])
        evid = next(e for e in proj["evidence"] if e["id"] == ev["id"])
        self.assertEqual(evid["excerpt"], ev["quote"])
        fonte = next(f for f in proj["sources"] if f["id"] == evid["source_id"])
        self.assertEqual(json.loads(fonte["locator"])["transcription_version"], 2)
        self.assertIn(dig["contexto_sha256"], fonte["version"])
        self.assertIsNone(gerar_plano(doc)["dataset"])
        plano = gerar_plano(doc, dataset="01_demo")
        self.assertEqual(plano, gerar_plano(proj, dataset="01_demo"))
        validar_plano(plano)
        self.assertEqual(doc, copia)
        # O plano continua contendo o SHA de todo o contexto original, inclusive
        # os qualificadores que não são campos nativos do plano legado.
        doc["evidence"][0]["transcription_version"] += 1
        self.assertNotEqual(plano["plan_version"], gerar_plano(doc, dataset="01_demo")["plan_version"])

    def test_alias_concorrente_e_limite_temporal_nao_vazam_ao_lote_integral(self):
        doc = entrevista_completa()
        outro = copy.deepcopy(doc["claims"][0])
        outro.update(id="outra-politica", key="rateio_cte", value="volume")
        doc["claims"].append(outro)
        dig = preparar_contexto(doc)
        self.assertEqual(dig["regras"]["rateio_cte"]["status"], "em_conflito")
        self.assertIsNone(dig["contexto_planejamento"])
        doc["claims"].pop()
        doc["claims"][0]["time_scope"] = "somente janeiro"
        dig = preparar_contexto(doc)
        self.assertIn("período", next(p["pergunta"] for p in dig["pendencias"] if p["campo"] == "rateio_cte"))

    def test_autoridade_declaracao_anterior_e_qualificador_desconhecido(self):
        doc = entrevista_completa()
        doc["claims"][0]["confirmation"]["role"] = "operacao"
        with self.assertRaises(ValueError):
            preparar_contexto(doc)
        doc = entrevista_completa()
        doc["claims"][0]["evidence_ids"] = [doc["claims"][0]["confirmation"]["evidence_id"]]
        self.assertIsNone(preparar_contexto(doc)["regras"]["rateio_cte"]["value"])
        doc = entrevista_completa()
        extra = copy.deepcopy(doc["claims"][0])
        extra.update(id="claim-adicional", key="tratamento_da_filial", value="excluir")
        doc["claims"].append(extra)
        dig = preparar_contexto(doc)
        self.assertTrue(any(p["campo"] == extra["key"] and extra["id"] in p["claim_ids"] for p in dig["pendencias"]))

    def test_chave_canonica_em_topico_alheio_nao_da_autoridade(self):
        doc = entrevista_completa()
        frete = doc["claims"][0]
        doc["gaps"] = []
        doc["required_topics"].pop("frete")
        doc["required_topics"]["objetivo"] = "operacao"
        frete.update(key="rateio_cte", topic="objetivo")
        frete["confirmation"]["role"] = "operacao"
        doc["evidence"][1]["participant_role"] = "operacao"
        dig = preparar_contexto(doc)
        self.assertIsNone(dig["regras"]["rateio_cte"]["value"])
        self.assertIn("frete_rateio", next(p["pergunta"] for p in dig["pendencias"] if p["campo"] == "rateio_cte"))
        # Mesmo no tópico correto, o papel operacional não confirma o rateio.
        frete["topic"] = "frete_rateio"
        doc["required_topics"] = {("frete_rateio" if k == "objetivo" else k): v for k, v in doc["required_topics"].items()}
        self.assertIsNone(preparar_contexto(doc)["regras"]["rateio_cte"]["confirmed_by"])

    def test_grupo_de_perfil_parcial_conserva_confirmacoes_individuais(self):
        doc = entrevista_completa()
        perfil = [c for c in doc["claims"] if c["topic"] == "fontes"]
        doc["claims"] = [c for c in doc["claims"] if c["topic"] != "fontes"]
        primeiro = perfil[0]
        primeiro.update(key="source_profile", value={"grain": "uma_entrega_por_pedido"}, kind="constraint")
        doc["claims"].append(primeiro)
        dig = preparar_contexto(doc)
        self.assertIsNone(dig["contexto_planejamento"])
        self.assertEqual(dig["vinculos"]["grain"]["confirmation"], primeiro["confirmation"])
        self.assertTrue({"timezone", "quantity_unit", "freight_link"} <= {p["campo"] for p in dig["pendencias"]})
        primeiro["value"]["regra_da_filial"] = 123
        self.assertIn("source_profile", {p["campo"] for p in preparar_contexto(doc)["pendencias"]})

    def test_restricao_ou_agregacao_adicional_exige_a_regra_correspondente(self):
        doc = entrevista_completa()
        doc["required_topics"]["ocupacao_agregacao"] = "operacao"
        claim = copy.deepcopy(next(c for c in doc["claims"] if c["key"] == "ocupacao_unidade"))
        claim.update(id="claim-agregacao", topic="ocupacao_agregacao", key="objetivo_ocupacao", kind="goal")
        doc["claims"].append(claim)
        self.assertIn("agregacao_ocupacao", {p["campo"] for p in preparar_contexto(doc)["pendencias"]})
        claim.update(key="agregacao_ocupacao", kind="rule", value="media_das_porcentagens")
        self.assertIsNone(preparar_contexto(doc)["contexto_planejamento"])
        claim["value"] = "soma_carga_por_viagem_dividida_pela_soma_capacidade_incluindo_vazias"
        d = preparar_contexto(doc)
        self.assertEqual(d["estado"], "pronto")
        self.assertEqual(d["vinculos"]["agregacao_ocupacao"]["confirmation"]["role"], "operacao")

    def test_lacuna_bloqueante_geral_e_inputs_pendentes(self):
        doc = entrevista_completa()
        doc["state"] = "rascunho"
        doc["pending_input_ids"] = ["nova-mensagem"]
        doc["gaps"].append({"id": "questao-externa", "topic": "filial", "key": "cobertura",
                            "question": "Quais filiais entraram no lote?", "blocking": True})
        dig = preparar_contexto(doc)
        self.assertIsNone(dig["contexto_planejamento"])
        self.assertTrue({"questao-externa", "revisao"} <= {p["campo"] for p in dig["pendencias"]})

    def test_legado_continua_com_rascunho_revisavel(self):
        doc = exemplo("0.1.0", "01_rateio_pendente")
        self.assertEqual(preparar_contexto(doc)["contexto_planejamento"], doc)
        self.assertEqual(gerar_plano(doc)["state"], "rascunho")


class ExportacaoDemo(unittest.TestCase):
    def test_arquivo_exportado_gera_plano_valido_para_o_painel(self):
        with tempfile.TemporaryDirectory() as pasta:
            arquivo = exportar(pasta, "demo")
            doc = json.loads(arquivo.read_text(encoding="utf-8"))
        self.assertEqual(arquivo.name, f"{doc['revision']}.json")
        self.assertEqual((doc["project_id"], doc["synthetic"]), ("demo", True))
        contexto = preparar_contexto(doc)
        self.assertEqual(contexto["estado"], "pronto")
        plano = gerar_plano(contexto["contexto_planejamento"], dataset="01_demo", destino="painel-demo",
                            custo_estimado_centavos=0)
        validar_plano(plano)
