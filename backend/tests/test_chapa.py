"""Chapa client tests with a fake HTTP transport (no network, no real Chapa account).

The JSON shapes follow Chapa's public documentation (developer.chapa.co). They prove our
parsing and safety logic, not that Chapa's live API behaves identically.
"""

import json
from decimal import Decimal

import httpx
import pytest

from app.errors import UpstreamError
from app.services.payments.chapa import ChapaGateway
from app.services.payments.gateway import CheckoutRequest, hmac_sha256_hex

REQUEST = CheckoutRequest(tx_ref="edu-abc", amount=450, currency="ETB", email="s@example.et",
                          first_name="Sara", last_name="Tesfaye",
                          callback_url="https://api.example/payments/webhook/chapa",
                          return_url="https://app.example/checkout/return?tx_ref=edu-abc")


def gateway(handler, webhook_secret="whsec"):
    transport = httpx.MockTransport(handler)
    client = httpx.Client(base_url="https://api.chapa.co/v1", transport=transport)
    return ChapaGateway("https://api.chapa.co/v1", "CHASECK_TEST-x", webhook_secret, http=client)


def test_initialize_sends_expected_request():
    seen = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["auth"] = request.headers["authorization"]
        seen["path"] = request.url.path
        seen["body"] = json.loads(request.content)
        return httpx.Response(200, json={"status": "success", "message": "Hosted Link",
                                         "data": {"checkout_url": "https://checkout.chapa.co/x"}})

    assert gateway(handler).initialize(REQUEST) == "https://checkout.chapa.co/x"
    assert seen["auth"] == "Bearer CHASECK_TEST-x"
    assert seen["path"] == "/v1/transaction/initialize"
    assert seen["body"]["tx_ref"] == "edu-abc" and seen["body"]["amount"] == "450"
    assert seen["body"]["currency"] == "ETB"


def test_initialize_failure_raises_upstream_error():
    def handler(_):
        return httpx.Response(400, json={"status": "failed", "message": "Invalid currency"})

    with pytest.raises(UpstreamError, match="Invalid currency"):
        gateway(handler).initialize(REQUEST)


def test_verify_success():
    def handler(request):
        assert request.url.path == "/v1/transaction/verify/edu-abc"
        return httpx.Response(200, json={"status": "success", "data": {
            "tx_ref": "edu-abc", "status": "success", "amount": 450, "currency": "ETB",
            "reference": "APfp1"}})

    result = gateway(handler).verify("edu-abc")
    assert (result.status, result.amount, result.currency) == ("success", Decimal("450"), "ETB")


def test_verify_unknown_transaction_is_pending():
    def handler(_):
        return httpx.Response(404, json={"status": "failed", "message": "Transaction not found"})

    assert gateway(handler).verify("edu-abc").status == "pending"


def test_verify_server_error_and_network_error():
    with pytest.raises(UpstreamError):
        gateway(lambda _: httpx.Response(503)).verify("edu-abc")

    def boom(_):
        raise httpx.ConnectError("no route")

    with pytest.raises(UpstreamError):
        gateway(boom).verify("edu-abc")


@pytest.mark.parametrize("header", ["x-chapa-signature", "chapa-signature"])
def test_webhook_signature(header):
    body = b'{"tx_ref":"edu-abc","status":"success"}'
    g = gateway(lambda _: httpx.Response(200))
    assert g.webhook_signature_valid(body, {header: hmac_sha256_hex("whsec", body)})
    assert not g.webhook_signature_valid(body, {header: hmac_sha256_hex("other", body)})
    assert not g.webhook_signature_valid(body + b" ", {header: hmac_sha256_hex("whsec", body)})


def test_webhook_rejected_when_secret_not_configured():
    body = b"{}"
    g = gateway(lambda _: httpx.Response(200), webhook_secret=None)
    assert not g.webhook_signature_valid(body, {"x-chapa-signature": hmac_sha256_hex("", body)})


def test_keys_are_read_from_secrets_manager_not_environment(settings, aws):
    """On AWS the Lambda gets only secret *ids*; the values are fetched at cold start."""
    from app import aws as aws_factory
    from app.container import build_container

    secrets = aws_factory.secrets_client(settings)
    key_arn = secrets.create_secret(Name="edustream/test/chapa-secret-key",
                                    SecretString="CHASECK_TEST-abc")["ARN"]
    hook_arn = secrets.create_secret(Name="edustream/test/chapa-webhook-secret",
                                     SecretString="hook-secret")["ARN"]
    chapa = settings.model_copy(update={
        "payment_gateway": "chapa",
        "chapa_secret_key_secret_id": key_arn,
        "chapa_webhook_secret_secret_id": hook_arn,
    })
    gateway = build_container(chapa).gateway
    assert isinstance(gateway, ChapaGateway)
    assert gateway._headers["Authorization"] == "Bearer CHASECK_TEST-abc"
    assert gateway._webhook_secret == "hook-secret"
