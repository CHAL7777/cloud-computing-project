import json

import pytest

from app.services.payments.mock import SIGNATURE_HEADER
from tests.conftest import published_course, register


@pytest.fixture
def paid(client, aws, settings):
    _, course, lesson = published_course(client, aws, settings, price=450)
    student, user = register(client)
    response = client.post("/payments/checkout", headers=student,
                           json={"courseId": course["courseId"]})
    assert response.status_code == 201, response.text
    return {"course": course, "lesson": lesson, "student": student, "user": user,
            "checkout": response.json()}


def media_status(client, paid):
    course, lesson = paid["course"], paid["lesson"]
    return client.get(f"/courses/{course['courseId']}/lessons/{lesson['lessonId']}/media",
                      headers=paid["student"]).status_code


def enrollments(client, headers):
    return client.get("/me/enrollments", headers=headers).json()["items"]


def test_checkout_creates_pending_payment(client, paid):
    checkout = paid["checkout"]
    assert checkout["status"] == "PENDING" and checkout["amount"] == 450
    assert checkout["checkoutUrl"].startswith("http://testserver/mock-gateway/checkout/edu-")
    page = client.get(checkout["checkoutUrl"].replace("http://testserver", ""))
    assert page.status_code == 200 and "450 ETB" in page.text


def test_nothing_unlocks_until_server_side_verification(client, paid):
    tx = paid["checkout"]["txRef"]
    # Polling the payment or "verifying" before paying never unlocks anything.
    assert client.get(f"/payments/{tx}", headers=paid["student"]).json()["status"] == "PENDING"
    assert client.post(f"/payments/{tx}/verify",
                       headers=paid["student"]).json()["status"] == "PENDING"
    assert media_status(client, paid) == 402
    assert enrollments(client, paid["student"]) == []


def test_successful_payment_flow_is_idempotent(client, paid):
    tx = paid["checkout"]["txRef"]
    redirect = client.post(f"/mock-gateway/checkout/{tx}?outcome=success", follow_redirects=False)
    assert redirect.status_code == 303
    assert redirect.headers["location"] == f"http://frontend.test/checkout/return?tx_ref={tx}"

    first = client.post(f"/payments/{tx}/verify", headers=paid["student"]).json()
    assert first["status"] == "SUCCESS"
    enrolled = enrollments(client, paid["student"])
    assert len(enrolled) == 1 and enrolled[0]["paymentRef"] == tx
    assert media_status(client, paid) == 200

    second = client.post(f"/payments/{tx}/verify", headers=paid["student"]).json()
    assert second["status"] == "SUCCESS"
    assert enrollments(client, paid["student"]) == enrolled  # unchanged, incl. enrolledAt


def test_cancelled_payment_does_not_enroll(client, paid):
    tx = paid["checkout"]["txRef"]
    client.post(f"/mock-gateway/checkout/{tx}?outcome=failed", follow_redirects=False)
    assert client.post(f"/payments/{tx}/verify",
                       headers=paid["student"]).json()["status"] == "FAILED"
    assert media_status(client, paid) == 402


def test_amount_mismatch_is_refused(client, paid, aws, settings):
    tx = paid["checkout"]["txRef"]
    # Simulate a manipulated checkout: the gateway recorded 1 ETB instead of 450.
    aws["dynamodb"].Table(settings.mock_gateway_table).update_item(
        Key={"txRef": tx}, UpdateExpression="SET amount = :a, #s = :s",
        ExpressionAttributeNames={"#s": "status"},
        ExpressionAttributeValues={":a": 1, ":s": "success"})
    result = client.post(f"/payments/{tx}/verify", headers=paid["student"]).json()
    assert result["status"] == "FAILED" and "mismatch" in result["failureReason"]
    assert media_status(client, paid) == 402


def test_payments_are_private_to_their_owner(client, paid):
    tx = paid["checkout"]["txRef"]
    other, _ = register(client)
    assert client.get(f"/payments/{tx}", headers=other).status_code == 404
    assert client.post(f"/payments/{tx}/verify", headers=other).status_code == 404


def _webhook(client, container, body: dict, signature: str | None = None):
    raw = json.dumps(body).encode()
    sig = signature if signature is not None else container.gateway.sign(raw)
    return client.post("/payments/webhook/mock", content=raw,
                       headers={"content-type": "application/json", SIGNATURE_HEADER: sig})


def test_webhook_requires_valid_signature(client, container, paid):
    tx = paid["checkout"]["txRef"]
    client.post(f"/mock-gateway/checkout/{tx}?outcome=success", follow_redirects=False)
    forged = _webhook(client, container, {"tx_ref": tx}, signature="0" * 64)
    assert forged.status_code == 401
    assert media_status(client, paid) == 402


def test_webhook_activates_once_even_when_replayed(client, container, paid):
    tx = paid["checkout"]["txRef"]
    client.post(f"/mock-gateway/checkout/{tx}?outcome=success", follow_redirects=False)
    for _ in range(3):  # gateways retry webhooks; replays must be harmless
        response = _webhook(client, container, {"event": "charge.success", "tx_ref": tx})
        assert response.status_code == 200
        assert response.json()["payment"]["status"] == "SUCCESS"
    assert len(enrollments(client, paid["student"])) == 1
    assert media_status(client, paid) == 200


def test_webhook_body_alone_cannot_unlock(client, container, paid):
    """A correctly signed webhook that *claims* success is still re-checked with the gateway,
    which says the customer never paid."""
    tx = paid["checkout"]["txRef"]
    response = _webhook(client, container, {"event": "charge.success", "tx_ref": tx,
                                            "status": "success"})
    assert response.json()["payment"]["status"] == "PENDING"
    assert media_status(client, paid) == 402


def test_webhook_edge_cases(client, container):
    assert _webhook(client, container, {"tx_ref": "edu-unknown"}).json() == {
        "received": True, "known": False}
    raw = b"not json"
    bad = client.post("/payments/webhook/mock", content=raw,
                      headers={SIGNATURE_HEADER: container.gateway.sign(raw)})
    assert bad.status_code == 422
    assert client.post("/payments/webhook/paypal", content=b"{}").status_code == 404


def test_checkout_rules(client, aws, settings):
    instructor, free_course, _ = published_course(client, aws, settings, price=0)
    student, _ = register(client)
    assert client.post("/payments/checkout", headers=student,
                       json={"courseId": free_course["courseId"]}).status_code == 409
    _, paid_course, _ = published_course(client, aws, settings, price=100)
    assert client.post("/payments/checkout", headers=instructor,
                       json={"courseId": paid_course["courseId"]}).status_code == 403
