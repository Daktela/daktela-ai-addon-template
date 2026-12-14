"""The `show_order` widget: its manifest entry and the API it calls."""

from collections.abc import Iterator
from datetime import date, timedelta

import pytest
from fastapi.testclient import TestClient

from server.app import create_app
from server.di import Container
from server.orders import service
from unit_tests.conftest import TENANT_HEADERS

WIDGET_HEADERS = {
    **TENANT_HEADERS,
    "X-Discussion-Id": "42",
    "X-Message-Id": "widget-invocation-1",
    "X-Request-Id": "request-1",
}


@pytest.fixture(autouse=True)
def _forget_moved_deliveries() -> Iterator[None]:
    service._moved_deliveries.clear()  # pyright: ignore[reportPrivateUsage]
    yield
    service._moved_deliveries.clear()  # pyright: ignore[reportPrivateUsage]


def _offered_slot(client: TestClient, index: int) -> dict[str, str]:
    return client.get("/api/widget/orders/order-12345", headers=WIDGET_HEADERS).json()["delivery_options"][index]


@pytest.fixture
def client() -> TestClient:
    return TestClient(create_app(Container()))


@pytest.fixture
def basic_client(monkeypatch: pytest.MonkeyPatch) -> TestClient:
    monkeypatch.setenv("ADDON_PROFILE", "basic")
    return TestClient(create_app(Container()))


def test_full_manifest_declares_the_widget(client: TestClient) -> None:
    manifest = client.get("/manifest", headers=TENANT_HEADERS).json()
    widget = next(integration for integration in manifest["integrations"] if integration["name"] == "show_order")

    assert manifest["has_widgets"] is True
    assert widget["type"] == "widget"
    assert widget["enabled_types"] == ["chatbot"]
    assert [argument["name"] for argument in widget["arguments"]] == ["order_id"]


def test_basic_manifest_has_no_widget(basic_client: TestClient) -> None:
    manifest = basic_client.get("/manifest", headers=TENANT_HEADERS).json()

    assert manifest["has_widgets"] is False
    assert "show_order" not in {integration["name"] for integration in manifest["integrations"]}


def test_basic_profile_does_not_serve_the_widget_api(basic_client: TestClient) -> None:
    assert basic_client.get("/api/widget/orders/order-12345", headers=WIDGET_HEADERS).status_code == 404


def test_get_order(client: TestClient) -> None:
    response = client.get("/api/widget/orders/order-12345", headers=WIDGET_HEADERS)

    assert response.status_code == 200
    body = response.json()
    assert body["order_id"] == "order-12345"
    assert body["status"] == "in_transit"
    assert [item["name"] for item in body["items"]] == ["Trail running shoes", "Merino socks"]
    assert body["delivery"]["day"] == (date.today() + timedelta(days=2)).isoformat()
    assert len(body["delivery_options"]) == 3


def test_get_unknown_order_is_404(client: TestClient) -> None:
    response = client.get("/api/widget/orders/not-an-order", headers=WIDGET_HEADERS)

    assert response.status_code == 404
    assert response.json() == {"detail": "Order not found"}


def test_widget_api_requires_an_api_key(client: TestClient) -> None:
    headers = {key: value for key, value in WIDGET_HEADERS.items() if key != "X-Api-Key"}

    assert client.get("/api/widget/orders/order-12345", headers=headers).status_code == 403


@pytest.mark.parametrize("missing", ["X-Customer", "X-Discussion-Id", "X-Message-Id", "X-Request-Id"])
def test_widget_api_requires_the_widget_context(client: TestClient, missing: str) -> None:
    headers = {key: value for key, value in WIDGET_HEADERS.items() if key != missing}

    assert client.get("/api/widget/orders/order-12345", headers=headers).status_code == 422


def test_reschedule_delivery(client: TestClient) -> None:
    original = client.get("/api/widget/orders/order-12345", headers=WIDGET_HEADERS).json()["delivery"]
    slot = _offered_slot(client, 1)

    response = client.post(
        "/api/widget/orders/order-12345/delivery", headers=WIDGET_HEADERS, json={"slot_id": slot["id"]}
    )

    assert response.status_code == 200
    assert response.json()["delivery"] == slot
    assert original in response.json()["delivery_options"]
    assert slot not in response.json()["delivery_options"]


def test_moved_delivery_is_what_the_widget_and_the_agent_see_next(client: TestClient) -> None:
    slot = _offered_slot(client, 2)
    client.post("/api/widget/orders/order-12345/delivery", headers=WIDGET_HEADERS, json={"slot_id": slot["id"]})

    widget = client.get("/api/widget/orders/order-12345", headers=WIDGET_HEADERS).json()
    tool = client.post(
        "/integration/v1/execute/order_lookup",
        headers=TENANT_HEADERS,
        json={"attributes": {"order_id": "order-12345"}, "discussion": {"messages": [], "sequence": 0}},
    ).json()["response"]

    assert widget["delivery"] == slot
    assert tool["estimated_delivery"] == f"{slot['day']} {slot['window']}"


def test_moved_delivery_stays_in_its_tenant(client: TestClient) -> None:
    slot = _offered_slot(client, 0)
    client.post("/api/widget/orders/order-12345/delivery", headers=WIDGET_HEADERS, json={"slot_id": slot["id"]})

    other_tenant = {**WIDGET_HEADERS, "X-Customer": "another-customer"}
    other = client.get("/api/widget/orders/order-12345", headers=other_tenant).json()

    assert other["delivery"] != slot


def test_reschedule_to_a_slot_that_is_not_offered_is_409(client: TestClient) -> None:
    response = client.post(
        "/api/widget/orders/order-12345/delivery", headers=WIDGET_HEADERS, json={"slot_id": "yesterday"}
    )

    assert response.status_code == 409
    assert response.json() == {"detail": "Slot 'yesterday' is not offered for order-12345"}


def test_reschedule_unknown_order_is_404(client: TestClient) -> None:
    response = client.post("/api/widget/orders/nope/delivery", headers=WIDGET_HEADERS, json={"slot_id": "x"})

    assert response.status_code == 404


def test_order_lookup_tells_the_agent_about_an_unknown_order(client: TestClient) -> None:
    response = client.post(
        "/integration/v1/execute/order_lookup",
        headers=TENANT_HEADERS,
        json={"attributes": {"order_id": "12345"}, "discussion": {"messages": [], "sequence": 0}},
    )

    assert response.status_code == 200
    assert response.json()["response"] == {"error": "No order 12345 was found."}


def test_openapi_widget_lists_only_widget_routes(client: TestClient) -> None:
    paths = client.get("/openapi-widget.json").json()["paths"]

    assert set(paths) == {"/api/widget/orders/{order_id}", "/api/widget/orders/{order_id}/delivery"}


@pytest.mark.parametrize("order_id", ["order-1%0A", "order-", "order-1x", "ORDER-1"])
def test_only_exact_order_ids_exist(client: TestClient, order_id: str) -> None:
    assert client.get(f"/api/widget/orders/{order_id}", headers=WIDGET_HEADERS).status_code == 404


def test_memory_keeps_only_the_last_moves(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(service, "MAX_MOVED_DELIVERIES", 2)
    for order_id in ("order-1", "order-2", "order-3"):
        slot = client.get(f"/api/widget/orders/{order_id}", headers=WIDGET_HEADERS).json()["delivery_options"][0]
        client.post(f"/api/widget/orders/{order_id}/delivery", headers=WIDGET_HEADERS, json={"slot_id": slot["id"]})

    assert [key[2] for key in service._moved_deliveries] == ["order-2", "order-3"]  # pyright: ignore[reportPrivateUsage]
