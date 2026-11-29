"""Gateway request contract: explicit reasoning, strict JSON and output limits."""
import json

import httpx
import pytest
from pydantic import ValidationError

from korda_context.config import Settings
from korda_context.llm import JsonModel, ModelError


@pytest.mark.parametrize("effort", ["", "low", "medium", "high"])
def test_reasoning_is_explicit_and_truncation_remains_an_error(effort):
    def gateway(request):
        payload = json.loads(request.content)
        if effort:
            assert payload["reasoning_effort"] == effort
        else:
            assert "reasoning_effort" not in payload
        assert payload["max_tokens"] == 3600
        assert payload["response_format"] == {"type": "json_object"}
        return httpx.Response(200, json={"choices": [{
            "finish_reason": "length",
            "message": {"content": '{"ok":true}'},
        }]})

    with httpx.Client(transport=httpx.MockTransport(gateway)) as client:
        model = JsonModel(api_key="synthetic", base_url="https://gateway.test",
                          model="explicit-model", max_tokens=3600,
                          reasoning_effort=effort, client=client)
        with pytest.raises(ModelError, match="incompleta"):
            model("Return JSON", "synthetic")


def test_reasoning_setting_from_environment(monkeypatch):
    monkeypatch.setenv("CONTEXT_DATABASE_URL", "postgresql://synthetic@localhost/synthetic")
    monkeypatch.setenv("CONTEXT_LLM_REASONING_EFFORT", "low")
    assert Settings.from_env().llm_reasoning_effort == "low"
    monkeypatch.setenv("CONTEXT_LLM_REASONING_EFFORT", "unsupported")
    with pytest.raises(ValidationError):
        Settings.from_env()


def test_explicit_reasoning_keeps_json_response_validation():
    with httpx.Client(transport=httpx.MockTransport(lambda request: httpx.Response(
        200, json={"choices": [{"finish_reason": "stop", "message": {"content": "[]"}}]}
    ))) as client:
        model = JsonModel(api_key="synthetic", base_url="https://gateway.test",
                          model="explicit-model", reasoning_effort="low", client=client)
        with pytest.raises(ModelError, match="JSON"):
            model("Return JSON", "synthetic")
