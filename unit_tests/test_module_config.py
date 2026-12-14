"""The `greeting_picker` module and the API of its configuration window."""

import pytest
from cw_addons.utils.test_helpers import DiscussionBuilder
from fastapi.testclient import TestClient

from server.app import create_app
from server.di import Container
from unit_tests.conftest import TENANT_HEADERS


@pytest.fixture
def client() -> TestClient:
    return TestClient(create_app(Container()))


@pytest.fixture
def basic_client(monkeypatch: pytest.MonkeyPatch) -> TestClient:
    monkeypatch.setenv("ADDON_PROFILE", "basic")
    return TestClient(create_app(Container()))


def _greeting_picker(client: TestClient) -> dict:
    manifest = client.get("/manifest", headers=TENANT_HEADERS).json()
    return next(module for module in manifest["modules"] if module["name"] == "greeting_picker")


def test_full_profile_turns_the_configuration_window_on(client: TestClient) -> None:
    assert _greeting_picker(client)["config_ui"] is True


def test_basic_profile_keeps_the_generated_form(basic_client: TestClient) -> None:
    assert _greeting_picker(basic_client)["config_ui"] is False


@pytest.mark.parametrize(
    ("locale", "first"), [("cs", "Dobrý den, jak vám mohu pomoci?"), ("en", "Hello, how can I help you?")]
)
def test_suggestions_follow_the_locale(client: TestClient, locale: str, first: str) -> None:
    response = client.get(f"/api/module-config/greeting_picker/suggestions/{locale}", headers=TENANT_HEADERS)

    assert response.status_code == 200
    assert response.json()[0] == {"text": first}


def test_suggestions_require_an_api_key(client: TestClient) -> None:
    headers = {key: value for key, value in TENANT_HEADERS.items() if key != "X-Api-Key"}

    assert client.get("/api/module-config/greeting_picker/suggestions/en", headers=headers).status_code == 403


def test_basic_profile_does_not_serve_the_window_api(basic_client: TestClient) -> None:
    response = basic_client.get("/api/module-config/greeting_picker/suggestions/en", headers=TENANT_HEADERS)

    assert response.status_code == 404


def test_module_sends_the_saved_greeting(client: TestClient) -> None:
    response = client.post(
        "/module/v1/execute/greeting_picker",
        headers=TENANT_HEADERS,
        json={
            "attributes": {"greeting": "Welcome!"},
            "discussion": DiscussionBuilder().build().model_dump(mode="json"),
        },
    )

    assert response.status_code == 200
    actions = response.json()["actions"]
    assert [(action["type"], action.get("text") or action.get("name")) for action in actions] == [
        ("message", "Welcome!"),
        ("output_port", "done"),
    ]
