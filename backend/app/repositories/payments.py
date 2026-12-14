"""Payments table (one item per checkout attempt, keyed by our transaction reference).

The critical operation is `complete_and_enroll`: marking the payment SUCCESS and
activating the enrollment happen in ONE DynamoDB transaction, conditioned on the payment
still being PENDING. Consequences:
  * a webhook and a browser "verify" call racing each other -> exactly one wins;
  * a gateway retrying the same webhook -> the second attempt is a harmless no-op;
  * a crash between the two writes is impossible — both apply or neither does.
"""

from botocore.exceptions import ClientError

from app.repositories.common import is_condition_failure, plain, utc_now


class PaymentRepository:
    def __init__(self, table, enrollments_table_name: str) -> None:
        self._table = table
        self._enrollments_table = enrollments_table_name

    def create(self, payment: dict) -> None:
        self._table.put_item(Item=payment, ConditionExpression="attribute_not_exists(txRef)")

    def get(self, tx_ref: str) -> dict | None:
        item = self._table.get_item(Key={"txRef": tx_ref}, ConsistentRead=True).get("Item")
        return plain(item) if item else None

    def set_checkout_url(self, tx_ref: str, url: str) -> None:
        self._table.update_item(
            Key={"txRef": tx_ref},
            UpdateExpression="SET checkoutUrl = :u, updatedAt = :now",
            ExpressionAttributeValues={":u": url, ":now": utc_now()},
        )

    def mark_failed(self, tx_ref: str, reason: str) -> bool:
        try:
            self._table.update_item(
                Key={"txRef": tx_ref},
                UpdateExpression="SET #s = :failed, failureReason = :r, updatedAt = :now",
                ConditionExpression="#s = :pending",
                ExpressionAttributeNames={"#s": "status"},
                ExpressionAttributeValues={
                    ":failed": "FAILED", ":pending": "PENDING", ":r": reason, ":now": utc_now()
                },
            )
        except ClientError as exc:
            if is_condition_failure(exc):
                return False
            raise
        return True

    def complete_and_enroll(self, payment: dict, gateway_reference: str | None,
                            enrollment: dict) -> bool:
        """Returns True if this call activated the enrollment, False if already done."""
        now = utc_now()
        try:
            self._table.meta.client.transact_write_items(
                TransactItems=[
                    {
                        "Update": {
                            "TableName": self._table.name,
                            "Key": {"txRef": payment["txRef"]},
                            "UpdateExpression": "SET #s = :success, gatewayReference = :ref, "
                            "verifiedAt = :now, updatedAt = :now",
                            "ConditionExpression": "#s = :pending",
                            "ExpressionAttributeNames": {"#s": "status"},
                            "ExpressionAttributeValues": {
                                ":success": "SUCCESS",
                                ":pending": "PENDING",
                                ":ref": gateway_reference or "",
                                ":now": now,
                            },
                        }
                    },
                    {"Put": {"TableName": self._enrollments_table, "Item": enrollment}},
                ]
            )
        except ClientError as exc:
            if is_condition_failure(exc):
                return False
            raise
        return True
