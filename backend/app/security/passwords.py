"""Password hashing with scrypt (Python standard library, no native dependency).

scrypt is deliberately slow and memory-hard, so a leaked hash cannot be brute-forced
cheaply. Each password gets its own random salt, so identical passwords produce
different hashes.

Stored format: scrypt$<n>$<r>$<p>$<salt_b64>$<hash_b64>
"""

import base64
import hashlib
import hmac
import secrets

_N, _R, _P, _DKLEN = 2**14, 8, 1, 64


def _b64(data: bytes) -> str:
    return base64.b64encode(data).decode("ascii")


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    derived = hashlib.scrypt(password.encode(), salt=salt, n=_N, r=_R, p=_P, dklen=_DKLEN)
    return f"scrypt${_N}${_R}${_P}${_b64(salt)}${_b64(derived)}"


def verify_password(password: str, encoded: str) -> bool:
    try:
        scheme, n, r, p, salt_b64, hash_b64 = encoded.split("$")
        if scheme != "scrypt":
            return False
        expected = base64.b64decode(hash_b64)
        derived = hashlib.scrypt(
            password.encode(),
            salt=base64.b64decode(salt_b64),
            n=int(n),
            r=int(r),
            p=int(p),
            dklen=len(expected),
        )
    except (ValueError, TypeError):
        return False
    # Constant-time comparison: response time does not reveal how many bytes matched.
    return hmac.compare_digest(derived, expected)


# Used when the e-mail does not exist, so "unknown user" and "wrong password" take the
# same time and an attacker cannot enumerate registered e-mails by timing.
DUMMY_HASH = hash_password(secrets.token_urlsafe(16))
