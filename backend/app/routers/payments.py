from fastapi import APIRouter, Depends, Request

from app.container import Container, get_container
from app.schemas import CheckoutCreate
from app.security.dependencies import current_principal
from app.security.tokens import Principal

router = APIRouter(tags=["payments"])


@router.post("/payments/checkout", status_code=201)
def checkout(body: CheckoutCreate, principal: Principal = Depends(current_principal),
             c: Container = Depends(get_container)) -> dict:
    return c.payments.start_checkout(principal, body.course_id)


@router.get("/payments/{tx_ref}")
def get_payment(tx_ref: str, principal: Principal = Depends(current_principal),
                c: Container = Depends(get_container)) -> dict:
    return c.payments.get_for_user(principal, tx_ref)


@router.post("/payments/{tx_ref}/verify")
def verify_payment(tx_ref: str, principal: Principal = Depends(current_principal),
                   c: Container = Depends(get_container)) -> dict:
    """Called by the frontend's return page. It does not trust the redirect: it makes the
    server ask the gateway, and only that answer can activate the enrollment."""
    return c.payments.verify_for_user(principal, tx_ref)


@router.post("/payments/webhook/{provider}")
async def webhook(provider: str, request: Request, c: Container = Depends(get_container)) -> dict:
    # The signature covers the exact bytes sent, so read the raw body (not re-serialized JSON).
    raw = await request.body()
    headers = {k.lower(): v for k, v in request.headers.items()}
    return c.payments.handle_webhook(provider, raw, headers)
