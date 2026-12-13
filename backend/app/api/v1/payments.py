import hmac
from datetime import datetime
from decimal import Decimal, InvalidOperation
from typing import Any, Literal, Optional

from fastapi import APIRouter, Depends, Header, HTTPException, Request, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.redis import check_rate_limit
from app.core.security import get_current_user
from app.db.session import get_db
from app.models.core import PaymentInvoice, User
from app.services.payments import (
    build_checkout_url,
    complete_payment_invoice,
    compute_click_complete_sign,
    compute_click_prepare_sign,
    create_payment_invoice,
    get_qr_topup_config,
    is_provider_configured,
    notify_admins_qr_topup,
    verify_payme_basic_auth,
)

router = APIRouter(prefix="/payments", tags=["Payments"])


class PaymentInvoiceCreateIn(BaseModel):
    provider: Literal["click", "payme"] = "click"
    amount: Decimal = Field(ge=Decimal("1000"), le=Decimal("50000000"))


class PaymentInvoiceOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    provider: str
    amount: Decimal
    status: str
    external_id: Optional[str] = None
    checkout_url: Optional[str] = None
    is_configured: bool = False
    created_at: datetime
    paid_at: Optional[datetime] = None


def _serialize_invoice(inv: PaymentInvoice) -> PaymentInvoiceOut:
    return PaymentInvoiceOut(
        id=inv.id,
        provider=inv.provider,
        amount=inv.amount,
        status=inv.status,
        external_id=inv.external_id,
        checkout_url=build_checkout_url(inv),
        is_configured=is_provider_configured(inv.provider),
        created_at=inv.created_at,
        paid_at=inv.paid_at,
    )


@router.get("/providers")
async def get_payment_providers() -> dict[str, Any]:
    return {
        "click": is_provider_configured("click"),
        "payme": is_provider_configured("payme"),
        "shop_join_fee": settings.SHOP_JOIN_FEE,
        "pro_shop_monthly_price": settings.PRO_SHOP_MONTHLY_PRICE,
        "qr_topup": get_qr_topup_config(),
    }


class QrTopupNotifyIn(BaseModel):
    provider: Literal["click_qr", "paynet_qr", "card"] = "click_qr"
    amount: Decimal = Field(ge=Decimal("1000"), le=Decimal("50000000"))


@router.post("/qr-notify")
async def notify_qr_topup(
    payload: QrTopupNotifyIn,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    await check_rate_limit(f"qr_notify:{user.id}", limit=3, window_seconds=120)
    invoice = await create_payment_invoice(db, user, payload.provider, payload.amount)
    sent = await notify_admins_qr_topup(
        user,
        payload.provider,
        payload.amount,
        invoice_id=invoice.id,
    )
    return {
        "ok": True,
        "invoice_id": invoice.id,
        "notified_admins": sent,
        "message": "To'lov xabari adminga yuborildi. Tasdiqlangach balansingiz yangilanadi.",
    }


@router.post("/invoices", response_model=PaymentInvoiceOut, status_code=status.HTTP_201_CREATED)
async def create_invoice(
    payload: PaymentInvoiceCreateIn,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> PaymentInvoiceOut:
    inv = await create_payment_invoice(db, user, payload.provider, payload.amount)
    return _serialize_invoice(inv)


@router.get("/invoices", response_model=list[PaymentInvoiceOut])
async def list_my_invoices(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[PaymentInvoiceOut]:
    res = await db.execute(
        select(PaymentInvoice)
        .where(PaymentInvoice.user_id == user.id)
        .order_by(PaymentInvoice.created_at.desc())
        .limit(30)
    )
    return [_serialize_invoice(inv) for inv in res.scalars().all()]


# =====================================================================
# CLICK SHOP API WEBHOOKS (Prepare & Complete)
# =====================================================================


async def _parse_click_body(request: Request) -> dict[str, str]:
    content_type = request.headers.get("content-type", "")
    if "application/json" in content_type:
        raw = await request.json()
        return {str(k): str(v) for k, v in raw.items()}
    form = await request.form()
    return {str(k): str(v) for k, v in form.items()}


@router.post("/click/prepare")
async def click_prepare(
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    data = await _parse_click_body(request)
    click_trans_id = data.get("click_trans_id", "")
    service_id = data.get("service_id", "")
    merchant_trans_id = data.get("merchant_trans_id", "")
    amount_raw = data.get("amount", "")
    action = data.get("action", "0")
    sign_time = data.get("sign_time", "")
    sign_string = data.get("sign_string", "")

    if not settings.CLICK_SECRET_KEY:
        return {"error": -8, "error_note": "Click is not configured"}

    expected = compute_click_prepare_sign(
        click_trans_id=click_trans_id,
        service_id=service_id,
        merchant_trans_id=merchant_trans_id,
        amount=amount_raw,
        action=action,
        sign_time=sign_time,
    )
    if not sign_string or not hmac.compare_digest(expected, sign_string):
        return {"error": -1, "error_note": "SIGN CHECK FAILED!"}

    if action != "0":
        return {"error": -3, "error_note": "Action not found"}

    try:
        invoice_id = int(merchant_trans_id)
        amount_val = Decimal(amount_raw)
    except (ValueError, InvalidOperation):
        return {"error": -8, "error_note": "Error in request from click"}

    res = await db.execute(select(PaymentInvoice).where(PaymentInvoice.id == invoice_id))
    invoice = res.scalar_one_or_none()
    if invoice is None or invoice.provider != "click":
        return {"error": -5, "error_note": "User/invoice does not exist"}
    if invoice.status == "paid":
        return {"error": -4, "error_note": "Already paid"}
    if invoice.status == "cancelled":
        return {"error": -9, "error_note": "Transaction cancelled"}
    if Decimal(invoice.amount) != amount_val:
        return {"error": -2, "error_note": "Incorrect parameter amount"}

    invoice.external_id = click_trans_id
    await db.commit()

    return {
        "click_trans_id": click_trans_id,
        "merchant_trans_id": merchant_trans_id,
        "merchant_prepare_id": invoice.id,
        "error": 0,
        "error_note": "Success",
    }


@router.post("/click/complete")
async def click_complete(
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    data = await _parse_click_body(request)
    click_trans_id = data.get("click_trans_id", "")
    service_id = data.get("service_id", "")
    merchant_trans_id = data.get("merchant_trans_id", "")
    merchant_prepare_id = data.get("merchant_prepare_id", "")
    amount_raw = data.get("amount", "")
    action = data.get("action", "1")
    sign_time = data.get("sign_time", "")
    sign_string = data.get("sign_string", "")
    try:
        click_error = int(data.get("error", "0") or "0")
    except ValueError:
        return {"error": -8, "error_note": "Error in request from click"}

    if not settings.CLICK_SECRET_KEY:
        return {"error": -8, "error_note": "Click is not configured"}

    expected = compute_click_complete_sign(
        click_trans_id=click_trans_id,
        service_id=service_id,
        merchant_trans_id=merchant_trans_id,
        merchant_prepare_id=merchant_prepare_id,
        amount=amount_raw,
        action=action,
        sign_time=sign_time,
    )
    if not sign_string or not hmac.compare_digest(expected, sign_string):
        return {"error": -1, "error_note": "SIGN CHECK FAILED!"}

    if action != "1":
        return {"error": -3, "error_note": "Action not found"}

    try:
        invoice_id = int(merchant_trans_id)
        amount_val = Decimal(amount_raw)
    except (ValueError, InvalidOperation):
        return {"error": -8, "error_note": "Error in request from click"}

    res = await db.execute(select(PaymentInvoice).where(PaymentInvoice.id == invoice_id))
    invoice = res.scalar_one_or_none()
    if invoice is None or invoice.provider != "click":
        return {"error": -5, "error_note": "User/invoice does not exist"}
    if merchant_prepare_id and merchant_prepare_id != str(invoice.id):
        return {"error": -6, "error_note": "Transaction does not exist"}
    if Decimal(invoice.amount) != amount_val:
        return {"error": -2, "error_note": "Incorrect parameter amount"}

    if click_error < 0:
        if invoice.status == "pending":
            invoice.status = "cancelled"
            await db.commit()
        return {"error": -9, "error_note": "Transaction cancelled"}

    if invoice.status == "cancelled":
        return {"error": -9, "error_note": "Transaction cancelled"}
    if invoice.status == "paid" and invoice.external_id and invoice.external_id != click_trans_id:
        return {"error": -4, "error_note": "Already paid"}

    invoice, _ = await complete_payment_invoice(db, invoice_id, external_id=click_trans_id)
    return {
        "click_trans_id": click_trans_id,
        "merchant_trans_id": merchant_trans_id,
        "merchant_confirm_id": invoice.id,
        "error": 0,
        "error_note": "Success",
    }


# =====================================================================
# PAYME MERCHANT API (JSON-RPC 2.0)
# =====================================================================


def _payme_error(req_id: Any, code: int, message: str) -> dict[str, Any]:
    return {
        "jsonrpc": "2.0",
        "id": req_id,
        "error": {"code": code, "message": {"uz": message, "ru": message, "en": message}},
    }


@router.post("/payme")
async def payme_webhook(
    request: Request,
    authorization: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    try:
        body = await request.json()
    except Exception:
        return _payme_error(None, -32700, "JSON formati noto'g'ri")
    req_id = body.get("id")
    method = body.get("method")
    params = body.get("params") or {}

    if not verify_payme_basic_auth(authorization):
        return _payme_error(req_id, -32504, "Autentifikatsiya xatosi")

    if method == "CheckPerformTransaction":
        account = params.get("account") or {}
        try:
            invoice_id = int(account.get("invoice_id"))
            amount_uzs = Decimal(str(params.get("amount", 0))) / Decimal("100")
        except (TypeError, ValueError, InvalidOperation):
            return _payme_error(req_id, -31050, "Hisob-faktura ID noto'g'ri")

        res = await db.execute(select(PaymentInvoice).where(PaymentInvoice.id == invoice_id))
        invoice = res.scalar_one_or_none()
        if invoice is None or invoice.provider != "payme":
            return _payme_error(req_id, -31050, "Hisob-faktura topilmadi")
        if invoice.status != "pending":
            return _payme_error(req_id, -31008, "To'lov allaqachon yakunlangan yoki bekor qilingan")
        if Decimal(invoice.amount) != amount_uzs:
            return _payme_error(req_id, -31001, "Summa mos kelmadi")
        return {"jsonrpc": "2.0", "id": req_id, "result": {"allow": True}}

    if method == "CreateTransaction":
        payme_tx_id = str(params.get("id") or "")
        account = params.get("account") or {}
        try:
            invoice_id = int(account.get("invoice_id"))
            amount_uzs = Decimal(str(params.get("amount", 0))) / Decimal("100")
        except (TypeError, ValueError, InvalidOperation):
            return _payme_error(req_id, -31050, "Hisob-faktura ID noto'g'ri")

        res = await db.execute(select(PaymentInvoice).where(PaymentInvoice.id == invoice_id))
        invoice = res.scalar_one_or_none()
        if invoice is None or invoice.provider != "payme":
            return _payme_error(req_id, -31050, "Hisob-faktura topilmadi")
        if invoice.status == "cancelled":
            return _payme_error(req_id, -31008, "Tranzaksiya bekor qilingan")
        if Decimal(invoice.amount) != amount_uzs:
            return _payme_error(req_id, -31001, "Summa mos kelmadi")
        if invoice.external_id and invoice.external_id != payme_tx_id:
            return _payme_error(req_id, -31050, "Boshqa tranzaksiya biriktirilgan")

        invoice.external_id = payme_tx_id
        await db.commit()
        create_ms = int(invoice.created_at.timestamp() * 1000)
        state = 2 if invoice.status == "paid" else 1
        return {
            "jsonrpc": "2.0",
            "id": req_id,
            "result": {
                "create_time": create_ms,
                "transaction": str(invoice.id),
                "state": state,
            },
        }

    if method == "PerformTransaction":
        payme_tx_id = str(params.get("id") or "")
        res = await db.execute(
            select(PaymentInvoice).where(
                PaymentInvoice.provider == "payme",
                PaymentInvoice.external_id == payme_tx_id,
            )
        )
        invoice = res.scalar_one_or_none()
        if invoice is None:
            return _payme_error(req_id, -31003, "Tranzaksiya topilmadi")
        if invoice.status == "cancelled":
            return _payme_error(req_id, -31008, "Tranzaksiya bekor qilingan")

        invoice, _ = await complete_payment_invoice(db, invoice.id, external_id=payme_tx_id)
        perform_ms = int((invoice.paid_at or invoice.created_at).timestamp() * 1000)
        return {
            "jsonrpc": "2.0",
            "id": req_id,
            "result": {
                "transaction": str(invoice.id),
                "perform_time": perform_ms,
                "state": 2,
            },
        }

    if method == "CancelTransaction":
        payme_tx_id = str(params.get("id") or "")
        res = await db.execute(
            select(PaymentInvoice).where(
                PaymentInvoice.provider == "payme",
                PaymentInvoice.external_id == payme_tx_id,
            )
        )
        invoice = res.scalar_one_or_none()
        if invoice is None:
            return _payme_error(req_id, -31003, "Tranzaksiya topilmadi")
        if invoice.status == "paid":
            return _payme_error(req_id, -31007, "Bajarilgan to'lovni bekor qilib bo'lmaydi")
        invoice.status = "cancelled"
        await db.commit()
        return {
            "jsonrpc": "2.0",
            "id": req_id,
            "result": {
                "transaction": str(invoice.id),
                "cancel_time": int(invoice.created_at.timestamp() * 1000),
                "state": -1,
            },
        }

    if method == "CheckTransaction":
        payme_tx_id = str(params.get("id") or "")
        res = await db.execute(
            select(PaymentInvoice).where(
                PaymentInvoice.provider == "payme",
                PaymentInvoice.external_id == payme_tx_id,
            )
        )
        invoice = res.scalar_one_or_none()
        if invoice is None:
            return _payme_error(req_id, -31003, "Tranzaksiya topilmadi")
        state = 2 if invoice.status == "paid" else (-1 if invoice.status == "cancelled" else 1)
        return {
            "jsonrpc": "2.0",
            "id": req_id,
            "result": {
                "create_time": int(invoice.created_at.timestamp() * 1000),
                "perform_time": int(invoice.paid_at.timestamp() * 1000) if invoice.paid_at else 0,
                "cancel_time": 0,
                "transaction": str(invoice.id),
                "state": state,
                "reason": None,
            },
        }

    return _payme_error(req_id, -32601, "Metod topilmadi")
