"""A stand-in payment gateway for local development and automated tests.

It behaves like an *external* system: it keeps its own ledger (a separate DynamoDB table,
created only in local environments) and our API learns the outcome only by calling
`verify()` — exactly the discipline required with the real Chapa API.
"""

import hmac
import json
import logging
from collections.abc import Mapping
from decimal import Decimal

import httpx

from app.repositories.common import plain, utc_now
from app.services.payments.gateway import CheckoutRequest, Verification, hmac_sha256_hex

logger = logging.getLogger(__name__)
SIGNATURE_HEADER = "x-mock-signature"


class MockGateway:
    name = "MOCK"

    def __init__(self, ledger_table, public_api_url: str, webhook_secret: str,
                 webhook_url: str | None = None) -> None:
        self._ledger = ledger_table
        self._public_api_url = public_api_url.rstrip("/")
        self._secret = webhook_secret
        self._webhook_url = webhook_url

    def initialize(self, request: CheckoutRequest) -> str:
        self._ledger.put_item(Item={
            "txRef": request.tx_ref,
            "amount": request.amount,
            "currency": request.currency,
            "email": request.email,
            "status": "pending",
            "returnUrl": request.return_url,
            "createdAt": utc_now(),
        })
        return f"{self._public_api_url}/mock-gateway/checkout/{request.tx_ref}"

    def verify(self, tx_ref: str) -> Verification:
        item = self.session(tx_ref)
        if not item:
            return Verification(tx_ref, "failed", None, None, None)
        return Verification(
            tx_ref=tx_ref,
            status=item["status"],
            amount=Decimal(str(item["amount"])),
            currency=item["currency"],
            reference=f"MOCK-{tx_ref[-10:].upper()}",
        )

    def session(self, tx_ref: str) -> dict | None:
        item = self._ledger.get_item(Key={"txRef": tx_ref}, ConsistentRead=True).get("Item")
        return plain(item) if item else None

    def settle(self, tx_ref: str, outcome: str) -> dict | None:
        """Simulates the customer finishing (or abandoning) the hosted checkout."""
        session = self.session(tx_ref)
        if not session or session["status"] != "pending":
            return session
        self._ledger.update_item(
            Key={"txRef": tx_ref},
            UpdateExpression="SET #s = :s, settledAt = :now",
            ExpressionAttributeNames={"#s": "status"},
            ExpressionAttributeValues={":s": outcome, ":now": utc_now()},
        )
        self._send_webhook(tx_ref, outcome)
        return self.session(tx_ref)

    def sign(self, raw_body: bytes) -> str:
        return hmac_sha256_hex(self._secret, raw_body)

    def webhook_signature_valid(self, raw_body: bytes, headers: Mapping[str, str]) -> bool:
        received = headers.get(SIGNATURE_HEADER)
        return bool(received) and hmac.compare_digest(received, self.sign(raw_body))

    def _send_webhook(self, tx_ref: str, outcome: str) -> None:
        if not self._webhook_url:
            return
        body = json.dumps({"event": f"charge.{outcome}", "tx_ref": tx_ref}).encode()
        try:
            httpx.post(self._webhook_url, content=body, timeout=5.0,
                       headers={"content-type": "application/json",
                                SIGNATURE_HEADER: self.sign(body)})
        except httpx.HTTPError:
            # Real gateways retry webhooks; our API also verifies on the return page.
            logger.warning("mock webhook delivery failed", extra={"tx_ref": tx_ref})
