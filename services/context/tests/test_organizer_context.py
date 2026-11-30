"""Organizer reads a projection; application still validates the entire revision."""
import json

import pytest

from korda_context.domain import new_context
from korda_context.organizer import Organizer, apply_proposal


PARTICIPANT = {"id": "synthetic-person", "roles": ["operacao", "financeiro"]}
TOPICS = {"otif_prazo": "operacao", "frete_rateio": "financeiro", "fontes": "operacao"}


def context_with_history(**metadata):
    quotes = ["OTIF usa a data prometida.", "Frete usa peso.", "ERP Atlas é a fonte."]
    archive = "Histórico sintético sem relação com a próxima pergunta. " * 1000
    text = " ".join(quotes) + " " + archive
    claims = [
        {"ref": str(i), "topic": topic, "key": key, "kind": "rule",
         "statement": quote, "value": value, "quote": quote}
        for i, (topic, key, quote, value) in enumerate(zip(
            TOPICS, ["prazo", "rateio", "erp"], quotes, ["data_prometida", "peso", "ERP Atlas"]))
    ]
    # A long old literal quotation is legitimate evidence, not model instructions.
    claims.append({"ref": "archive", "topic": "fontes", "key": "archive", "kind": "process",
                   "statement": "Histórico sintético.", "value": "synthetic", "quote": archive})
    return apply_proposal(new_context("synthetic", TOPICS), "original", text, PARTICIPANT,
                          {"base_revision": 0, "claims": claims}, TOPICS, **metadata)


def capture(context, text, pending=(), **kwargs):
    sent = []
    organizer = Organizer(lambda _, data: sent.append(json.loads(data)) or
                          {"base_revision": context.revision})
    organizer.propose(context, text, PARTICIPANT, pending, **kwargs)
    return sent[0]


def test_current_question_selects_topic_without_sending_evidence_archive():
    context = context_with_history()
    before = context.model_dump(mode="json")
    sent = capture(context, "A data acordada com o cliente.", question_topic="otif_prazo")
    view = sent["context"]
    assert {c["topic"] for c in view["claims"]} == {"otif_prazo"}
    assert "evidence" not in view and "processed_input_ids" not in view
    assert {g["topic"] for g in view["blockers"]} == set(TOPICS)
    assert len(json.dumps(sent)) < len(json.dumps(before)) / 5
    assert context.model_dump(mode="json") == before


def test_pending_confirmation_keeps_exact_claim_and_authority():
    context = context_with_history()
    target = next(c for c in context.claims if c.topic == "frete_rateio")
    sent = capture(context, "confirmo", [target.id])
    assert {c["id"] for c in sent["context"]["claims"]} == {target.id}
    assert sent["pending_confirmation_ids"] == [target.id]
    assert sent["participant"]["roles"] == ["operacao", "financeiro"]
    assert sent["context"]["required_topics"] == TOPICS


def test_unclassified_answer_falls_back_to_active_facts_without_archive():
    context = context_with_history()
    view = capture(context, "Uma nova informação empresarial.")["context"]
    assert {c["id"] for c in view["claims"]} == {c.id for c in context.claims}
    assert "evidence" not in view


def test_confirmation_still_applies_to_complete_history():
    context = context_with_history()
    target = next(c for c in context.claims if c.topic == "frete_rateio")
    before = context.model_dump(mode="json")
    organizer = Organizer(lambda _, data: {
        "base_revision": json.loads(data)["context"]["revision"],
        "confirm_claim_ids": [target.id],
    })
    result = organizer.organize(context, "answer", "confirmo", PARTICIPANT, TOPICS,
                                [target.id], question_topic="frete_rateio")
    assert result.revision == context.revision + 1
    assert len(result.claims) == len(context.claims)
    assert result.evidence[:len(context.evidence)] == context.evidence
    assert next(c for c in result.claims if c.id == target.id).state == "confirmada"
    assert context.model_dump(mode="json") == before


def test_compact_input_does_not_allow_unauthorized_confirmation():
    context = context_with_history()
    target = next(c for c in context.claims if c.topic == "frete_rateio")
    organizer = Organizer(lambda _, data: {
        "base_revision": context.revision, "confirm_claim_ids": [target.id]})
    with pytest.raises(ValueError, match="role cannot confirm"):
        organizer.organize(context, "answer", "confirmo",
                           {"id": "other", "role": "operacao"}, TOPICS, [target.id])


def test_conflicting_rules_remain_visible_for_explicit_correction():
    first = context_with_history()
    text = "Frete usa volume."
    conflict = apply_proposal(first, "conflict", text, PARTICIPANT,
        {"base_revision": first.revision, "claims": [{
            "ref": "alternative", "topic": "frete_rateio", "key": "rateio",
            "kind": "rule", "statement": text, "value": "volume", "quote": text,
        }]}, TOPICS)
    before = conflict.model_dump(mode="json")
    view = capture(conflict, "Correção: o frete usa peso.")["context"]
    assert {c["value"] for c in view["claims"]} == {"peso", "volume"}
    assert all(c["state"] == "em_conflito" for c in view["claims"])
    assert conflict.model_dump(mode="json") == before


def test_audio_correction_includes_claims_backed_by_original_transcript():
    context = context_with_history(input_kind="audio", transcription_version=1)
    view = capture(context, "Correção da transcrição.",
                   question_topic="otif_prazo", correction_input_ids=["original"])["context"]
    assert set(view["transcription_correction_claim_ids"]) == {c.id for c in context.claims}
    assert {c["id"] for c in view["claims"]} == {c.id for c in context.claims}


def test_relation_neighborhood_keeps_both_endpoints_and_related_facts():
    context = context_with_history()
    text = "OTIF consulta ERP Atlas."
    context = apply_proposal(context, "relation", text, PARTICIPANT,
        {"base_revision": context.revision, "entities": [
            {"ref": "metric", "topic": "otif_prazo", "kind": "indicator",
             "name": "OTIF", "quote": "OTIF"},
            {"ref": "erp", "topic": "fontes", "kind": "system",
             "name": "ERP Atlas", "quote": "ERP Atlas"},
        ], "relations": [{
            "topic": "otif_prazo", "source_ref": "metric", "target_ref": "erp",
            "kind": "consulta", "quote": text,
        }]}, TOPICS)
    view = capture(context, "A data prometida.", question_topic="otif_prazo")["context"]
    endpoints = {e["id"] for e in view["entities"]}
    assert len(view["relations"]) == 1
    assert view["relations"][0]["source_id"] in endpoints
    assert view["relations"][0]["target_id"] in endpoints
    assert {"otif_prazo", "fontes"} <= {c["topic"] for c in view["claims"]}
    assert "frete_rateio" not in {c["topic"] for c in view["claims"]}


def test_model_cannot_rewrite_an_unloaded_fact_without_current_evidence():
    context = context_with_history()
    before = context.model_dump(mode="json")
    organizer = Organizer(lambda _, data: {
        "base_revision": context.revision, "claims": [{
            "ref": "forged", "topic": "frete_rateio", "key": "rateio",
            "kind": "rule", "statement": "Frete usa volume.",
            "value": "volume", "quote": "Frete usa volume.",
        }]})
    with pytest.raises(ValueError, match="quote absent"):
        organizer.organize(context, "answer", "A data prometida.", PARTICIPANT,
                           TOPICS, question_topic="otif_prazo")
    assert context.model_dump(mode="json") == before
