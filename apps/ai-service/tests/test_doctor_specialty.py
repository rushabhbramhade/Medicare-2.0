import asyncio

from app.doctor_specialty import recommend_specialty


class FailingClient:
    async def generate(self, **kwargs):
        raise RuntimeError("provider unavailable")


class MalformedClient:
    async def generate(self, **kwargs):
        return "not json", "test-model"


class ValidClient:
    async def generate(self, **kwargs):
        return (
            '{"suggestions":[{"specialtyId":"dermatology","reason":"Skin concerns are commonly assessed by dermatologists."}],"emergency":false}',
            "test-model",
        )


def test_urgent_concern_returns_emergency_without_model_call():
    result = asyncio.run(recommend_specialty("I have chest pain and difficulty breathing", "en", FailingClient()))

    assert result.emergency is True
    assert result.suggestions == []
    assert "112" in result.emergencyGuidance


def test_fallback_maps_skin_concern_to_dermatology():
    result = asyncio.run(recommend_specialty("I have an itchy skin rash", "en", FailingClient()))

    assert result.emergency is False
    assert result.suggestions[0].specialtyId == "dermatology"
    assert result.provider == "fallback"


def test_malformed_model_output_uses_fallback():
    result = asyncio.run(recommend_specialty("My child has a fever", "en", MalformedClient()))

    assert result.suggestions
    assert result.provider == "fallback"


def test_valid_model_output_is_accepted():
    result = asyncio.run(recommend_specialty("I have an itchy skin rash", "en", ValidClient()))

    assert result.suggestions[0].specialtyId == "dermatology"
    assert result.provider == "gemini"
    assert result.model == "test-model"
