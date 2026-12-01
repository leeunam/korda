"""Revisão sintética completa da entrevista, para rodar o painel sem a descoberta ao vivo.

Monta uma exportação de contexto v0.2.0 com todas as regras da demo 01 confirmadas pelo papel
cadastrado, a partir dos exemplos versionados em `packages/contracts/context/`. Participantes,
falas e confirmações são sintéticos.

    python -m korda_planning.demo --exports runs/exports --projeto demo
"""

import argparse
import copy
import json
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[3]
EXEMPLOS = RAIZ / "packages/contracts/context"

# Regra do plano legado → tópico obrigatório da entrevista v0.2.0.
TOPICOS = {"deduplicar_cte": "frete_deduplicacao", "excluir_cancelados": "frete_cancelamento",
           "excluir_tipos_viagem": "frete_elegibilidade", "no_prazo": "otif_prazo", "completo": "otif_completude",
           "sem_data_realizada": "otif_data_ausente", "prazo_conta_sabado": "otif_sabado",
           "ocupacao_unidade": "ocupacao_unidade"}


def _exemplo(versao, nome):
    return json.loads((EXEMPLOS / f"v{versao}/examples/{nome}.json").read_text(encoding="utf-8"))


def entrevista_completa(projeto=None):
    """Revisão confirmada (03_confirmed) acrescida das demais regras e do perfil das fontes."""
    doc = _exemplo("0.2.0", "03_confirmed")
    legado = _exemplo("0.1.0", "02_rateio_confirmado")
    doc["required_topics"].update(dict.fromkeys(TOPICOS.values(), "operacao"), fontes="dados")
    valores = {k: v["value"] for k, v in legado["rules"].items() if k != "rateio_cte"}
    perfil = {k: v for k, v in legado["source_profile"].items() if k != "evidence_ids"}
    modelo = copy.deepcopy(doc["claims"][0])
    for chave, valor in {**valores, **perfil}.items():
        papel, topico = ("dados", "fontes") if chave in perfil else ("operacao", TOPICOS[chave])
        citacao = chave + " = " + json.dumps(valor, ensure_ascii=False)
        referencias = []
        for sufixo, texto in [("declaracao", citacao), ("confirmacao", "Confirmo.")]:
            entrada = chave + "-" + sufixo
            id_evidencia = "ev-" + entrada
            doc["processed_input_ids"].append(entrada)
            doc["evidence"].append({
                **doc["evidence"][0], "id": id_evidencia, "input_id": entrada, "source_id": entrada,
                "participant_id": "participante-" + papel, "participant_role": papel,
                "quote": texto, "start_offset": 7, "end_offset": 7 + len(texto),
            })
            referencias.append(id_evidencia)
        doc["claims"].append({
            **modelo, "id": "claim-" + chave, "topic": topico, "key": chave, "value": valor, "statement": citacao,
            "kind": "source" if chave in perfil else "rule",
            "source_verification": "nao_inspecionada" if chave in perfil else None,
            "confirmation": {"evidence_id": referencias[-1], "participant_id": "participante-" + papel, "role": papel},
            "evidence_ids": referencias,
        })
    if projeto is not None:
        doc["project_id"] = projeto
    return doc


def exportar(pasta, projeto):
    """Grava `<pasta>/<projeto>/<revisão>.json`, o formato lido pelo operador em KORDA_OPERADOR_EXPORTS."""
    doc = entrevista_completa(projeto)
    destino = Path(pasta) / projeto / f"{doc['revision']}.json"
    destino.parent.mkdir(parents=True, exist_ok=True)
    destino.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return destino


def main():
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--exports", type=Path, required=True, help="diretório de KORDA_OPERADOR_EXPORTS")
    parser.add_argument("--projeto", required=True, help="valor de KORDA_OPERADOR_PROJETO")
    args = parser.parse_args()
    print(exportar(args.exports, args.projeto))


if __name__ == "__main__":
    main()
