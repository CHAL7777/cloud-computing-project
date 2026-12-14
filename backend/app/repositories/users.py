"""Users table.

Key design: partition key `userId`.

DynamoDB cannot enforce a UNIQUE constraint on a non-key attribute such as e-mail, and a
GSI is eventually consistent (two sign-ups could both "see" the address as free). The
standard pattern is a *guard item*: alongside the user we write an item whose key is
`EMAIL#<address>`, in the same transaction, with `attribute_not_exists`. If either write
fails, neither is applied. The guard also gives an O(1) lookup for login.
"""

from botocore.exceptions import ClientError

from app.errors import ConflictError
from app.repositories.common import is_condition_failure, plain


def normalize_email(email: str) -> str:
    return email.strip().lower()


class UserRepository:
    def __init__(self, table) -> None:
        self._table = table

    def create(self, user: dict) -> None:
        email = normalize_email(user["email"])
        guard = {"userId": f"EMAIL#{email}", "entityType": "EMAIL_GUARD", "ownerId": user["userId"]}
        try:
            self._table.meta.client.transact_write_items(
                TransactItems=[
                    {
                        "Put": {
                            "TableName": self._table.name,
                            "Item": {**user, "email": email, "entityType": "USER"},
                            "ConditionExpression": "attribute_not_exists(userId)",
                        }
                    },
                    {
                        "Put": {
                            "TableName": self._table.name,
                            "Item": guard,
                            "ConditionExpression": "attribute_not_exists(userId)",
                        }
                    },
                ]
            )
        except ClientError as exc:
            if is_condition_failure(exc):
                raise ConflictError("An account with this e-mail already exists") from exc
            raise

    def put_profile(self, user: dict) -> None:
        """Write a profile whose identity is owned by Amazon Cognito.

        Cognito already guarantees one account per e-mail, so (unlike `create`) this write
        is unconditional and idempotent; the guard item is kept for `get_by_email`.
        """
        email = normalize_email(user["email"])
        guard = {"userId": f"EMAIL#{email}", "entityType": "EMAIL_GUARD", "ownerId": user["userId"]}
        self._table.meta.client.transact_write_items(
            TransactItems=[
                {"Put": {"TableName": self._table.name,
                         "Item": {**user, "email": email, "entityType": "USER"}}},
                {"Put": {"TableName": self._table.name, "Item": guard}},
            ]
        )

    def delete(self, user_id: str, email: str) -> None:
        """Remove a profile and its e-mail guard (used when an unverified sign-up is replaced)."""
        self._table.meta.client.transact_write_items(
            TransactItems=[
                {"Delete": {"TableName": self._table.name, "Key": {"userId": user_id}}},
                {
                    "Delete": {
                        "TableName": self._table.name,
                        "Key": {"userId": f"EMAIL#{normalize_email(email)}"},
                        # Only if the guard still points at this user.
                        "ConditionExpression": "attribute_not_exists(userId) OR ownerId = :owner",
                        "ExpressionAttributeValues": {":owner": user_id},
                    }
                },
            ]
        )

    def get(self, user_id: str) -> dict | None:
        item = self._table.get_item(Key={"userId": user_id}).get("Item")
        return plain(item) if item and item.get("entityType") == "USER" else None

    def get_by_email(self, email: str) -> dict | None:
        guard = self._table.get_item(
            Key={"userId": f"EMAIL#{normalize_email(email)}"}, ConsistentRead=True
        ).get("Item")
        return self.get(guard["ownerId"]) if guard else None
