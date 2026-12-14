"""A tiny hosted-checkout page for the mock gateway (local/test environments only)."""

import html
from typing import Literal

from fastapi import APIRouter, Depends
from fastapi.responses import HTMLResponse, RedirectResponse

from app.container import Container, get_container
from app.errors import NotFoundError
from app.services.payments.mock import MockGateway

router = APIRouter(prefix="/mock-gateway", tags=["mock-gateway"], include_in_schema=False)


def _mock(c: Container) -> MockGateway:
    if not isinstance(c.gateway, MockGateway):
        raise NotFoundError("Mock gateway disabled")
    return c.gateway


@router.get("/checkout/{tx_ref}", response_class=HTMLResponse)
def checkout_page(tx_ref: str, c: Container = Depends(get_container)) -> str:
    session = _mock(c).session(tx_ref)
    if not session:
        raise NotFoundError("Unknown checkout session")
    ref = html.escape(tx_ref)
    disabled = "" if session["status"] == "pending" else "disabled"
    return f"""<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Mock checkout</title>
<style>body{{font:16px system-ui,sans-serif;max-width:420px;margin:40px auto;padding:0 16px;
color:#1f2937}}.card{{border:1px solid #e5e7eb;border-radius:12px;padding:24px}}
.amt{{font-size:32px;font-weight:700}}button{{width:100%;padding:12px;margin-top:12px;
border-radius:8px;border:0;font-size:16px;cursor:pointer}}.ok{{background:#047857;color:#fff}}
.no{{background:#f3f4f6}}.tag{{display:inline-block;background:#fef3c7;color:#92400e;
padding:2px 8px;border-radius:999px;font-size:12px}}</style></head><body><div class="card">
<span class="tag">SANDBOX — no real money moves</span><h1>Mock payment gateway</h1>
<p class="amt">{int(session["amount"])} {html.escape(session["currency"])}</p>
<p>Reference: <code>{ref}</code><br>Status: <b>{html.escape(session["status"])}</b></p>
<form method="post" action="{ref}?outcome=success">
<button class="ok" {disabled}>Pay (simulate Telebirr success)</button></form>
<form method="post" action="{ref}?outcome=failed">
<button class="no" {disabled}>Cancel payment</button></form></div></body></html>"""


@router.post("/checkout/{tx_ref}")
def settle(tx_ref: str, outcome: Literal["success", "failed"],
           c: Container = Depends(get_container)) -> RedirectResponse:
    session = _mock(c).settle(tx_ref, outcome)
    if not session:
        raise NotFoundError("Unknown checkout session")
    # Like a real gateway: send the browser back to the merchant's return URL.
    return RedirectResponse(session["returnUrl"], status_code=303)
