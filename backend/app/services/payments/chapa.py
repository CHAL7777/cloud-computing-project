"""Chapa (https://developer.chapa.co) gateway client.

Chapa's hosted checkout offers Telebirr, CBE Birr, M-Pesa, cards and others, so Telebirr is
reached through Chapa rather than through a separate integration.

Status: implemented and unit-tested against recorded/mocked HTTP responses. It has NOT
been exercised against the live Chapa sandbox (that needs a test secret key).
"""

import hmac
from collections.abc import Mapping
from decimal import Decimal, InvalidOperation

import httpx

from app.errors import UpstreamError
from app.services.payments.gateway import CheckoutRequest, Verification, hmac_sha256_hex

_STATUS_MAP = {"success": "success", "pending": "pending", "failed": "failed"}


class ChapaGateway:
    name = "CHAPA"

    def __init__(self, base_url: str, secret_key: str, webhook_secret: str | None,
                 http: httpx.Client | None = None) -> None:
        self._http = http or httpx.Client(base_url=base_url, timeout=10.0)
        self._headers = {"Authorization": f"Bearer {secret_key}"}
        self._webhook_secret = webhook_secret

    def initialize(self, request: CheckoutRequest) -> str:
        payload = {
            "amount": str(request.amount),
            "currency": request.currency,
            "email": request.email,
            "first_name": request.first_name,
            "last_name": request.last_name,
            "tx_ref": request.tx_ref,
            "callback_url": request.callback_url,
            "return_url": request.return_url,
        }
        body = self._call("POST", "/transaction/initialize", json=payload)
        try:
            return body["data"]["checkout_url"]
        except (KeyError, TypeError) as exc:
            raise UpstreamError("Chapa returned no checkout URL") from exc

    def verify(self, tx_ref: str) -> Verification:
        try:
            response = self._http.get(f"/transaction/verify/{tx_ref}", headers=self._headers)
        except httpx.HTTPError as exc:
            raise UpstreamError("Chapa is unreachable") from exc
        if response.status_code >= 500:
            raise UpstreamError(f"Chapa error {response.status_code}")
        body = _json(response)
        data = body.get("data") or {}
        if response.status_code != 200 or body.get("status") != "success" or not data:
            # Unknown / not-yet-paid transactions come back as 4xx: treat as still pending.
            return Verification(tx_ref, "pending", None, None, None)
        return Verification(
            tx_ref=str(data.get("tx_ref", "")),
            status=_STATUS_MAP.get(str(data.get("status", "")).lower(), "pending"),
            amount=_decimal(data.get("amount")),
            currency=data.get("currency"),
            reference=data.get("reference"),
        )

    def webhook_signature_valid(self, raw_body: bytes, headers: Mapping[str, str]) -> bool:
        if not self._webhook_secret:
            return False
        expected = hmac_sha256_hex(self._webhook_secret, raw_body)
        # Chapa's documentation names both headers; accept either, compare in constant time.
        for header in ("x-chapa-signature", "chapa-signature"):
            received = headers.get(header)
            if received and hmac.compare_digest(received, expected):
                return True
        return False

    def _call(self, method: str, path: str, **kwargs) -> dict:
        try:
            response = self._http.request(method, path, headers=self._headers, **kwargs)
        except httpx.HTTPError as exc:
            raise UpstreamError("Chapa is unreachable") from exc
        body = _json(response)
        if response.status_code != 200 or body.get("status") != "success":
            raise UpstreamError(f"Chapa rejected the request: {body.get('message', 'unknown')}")
        return body


def _json(response: httpx.Response) -> dict:
    try:
        value = response.json()
    except ValueError:
        return {}
    return value if isinstance(value, dict) else {}


def _decimal(value) -> Decimal | None:
    try:
        return Decimal(str(value)) if value is not None else None
    except InvalidOperation:
        return None
