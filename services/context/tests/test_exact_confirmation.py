"""An exact answer to one sent challenge needs application checks, not model JSON."""
import pytest

from korda_context.organizer import Organizer, apply_proposal
from test_semantics import declared, FINANCE, OPERATOR, ROLES


def unavailable_model(system, data):
    raise AssertionError("Exact confirmation must not call a model")


@pytest.mark.parametrize("text", ["confirmo", "Sim", "CONFIRMO.", "sim, confirmo"])
def test_exact_confirmation_is_applied_without_model_json(text):
    before = declared()
    claim_id = before.claims[0].id
    after = Organizer(unavailable_model).organize(
        before, "answer", text, FINANCE, ROLES, [claim_id])
    assert after.claims[0].id == claim_id
    assert after.claims[0].state == "confirmada"
    assert after.evidence[-1].quote == text
    assert after.evidence[-1].participant_id == FINANCE["id"]
    assert after.revision == before.revision + 1
    assert before.claims[0].state == "declarada"


def test_exact_confirmation_does_not_bypass_role_authority():
    before = declared()
    with pytest.raises(ValueError, match="role cannot confirm"):
        Organizer(unavailable_model).organize(
            before, "answer", "confirmo", OPERATOR, ROLES, [before.claims[0].id])
    assert before.claims[0].state == "declarada"


@pytest.mark.parametrize("pending,text", [
    ([], "confirmo"),
    (["one", "two"], "confirmo"),
    (["one"], "confirmo, mas depende do cliente"),
    (["one"], "não confirmo"),
])
def test_missing_ambiguous_or_qualified_confirmation_does_not_use_shortcut(pending, text):
    before = declared()
    called = []
    organizer = Organizer(lambda system, data: called.append(data) or
                          {"base_revision": before.revision})
    after = organizer.organize(before, "answer", text, FINANCE, ROLES, pending)
    assert len(called) == 1
    assert after.claims[0].state == "declarada"


def test_unknown_pending_id_cannot_be_confirmed():
    before = declared()
    with pytest.raises(ValueError, match="previously sent"):
        Organizer(unavailable_model).organize(
            before, "answer", "confirmo", FINANCE, ROLES, ["unknown"])


@pytest.mark.parametrize("metadata", [
    {"input_kind": "audio", "transcription_version": 1},
    {"correction_input_ids": ["turno1"]},
])
def test_audio_and_transcript_corrections_still_use_organizer(metadata):
    before = declared()
    called = []
    organizer = Organizer(lambda system, data: called.append(data) or
                          {"base_revision": before.revision})
    after = organizer.organize(before, "answer", "confirmo", FINANCE, ROLES,
                               [before.claims[0].id], **metadata)
    assert len(called) == 1
    assert after.claims[0].state == "declarada"


def test_conflicting_claim_cannot_be_confirmed_by_shortcut():
    before = declared()
    text = "O frete usa volume."
    conflict = apply_proposal(before, "conflict", text, FINANCE,
        {"base_revision": before.revision, "claims": [{
            "ref": "other", "topic": "frete", "key": "rateio", "kind": "rule",
            "statement": text, "quote": text, "value": "volume",
        }]}, ROLES)
    with pytest.raises(ValueError, match="resolve the conflict"):
        Organizer(unavailable_model).organize(
            conflict, "answer", "confirmo", FINANCE, ROLES, [conflict.claims[0].id])
