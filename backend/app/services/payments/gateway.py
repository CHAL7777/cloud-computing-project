"""Payment gateway abstraction (Chapa in production, a mock locally)."""

import hashlib
import hmac
from collections.abc import Mapping
from dataclasses import dataclass
from decimal import Decimal
from typing import Literal, Protocol


@dataclass(frozen=True)
class CheckoutRequest:
    tx_ref: str
    amount: int
    currency: str
    email: str
    first_name: str
    last_name: str
    callback_url: str
    return_url: str


@dataclass(frozen=True)
class Verification:
    """What the gateway says about a transaction when *we* ask it (server to server)."""

    tx_ref: str
    status: Literal["success", "pending", "failed"]
    amount: Decimal | None
    currency: str | None
    reference: str | None


class PaymentGateway(Protocol):
    name: str  # stored on the payment record: "CHAPA" or "MOCK"

    def initialize(self, request: CheckoutRequest) -> str:
        """Create a hosted checkout session and return its URL."""

    def verify(self, tx_ref: str) -> Verification:
        """Ask the gateway for the authoritative status of a transaction."""

    def webhook_signature_valid(self, raw_body: bytes, headers: Mapping[str, str]) -> bool:
        """Check that a webhook really came from the gateway."""


def hmac_sha256_hex(secret: str, body: bytes) -> str:
    return hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()
