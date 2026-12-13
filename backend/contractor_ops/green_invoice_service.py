import json
import time
import hashlib
import logging
from datetime import datetime, timezone
from typing import Optional
from urllib.parse import urlsplit

import httpx

logger = logging.getLogger(__name__)

GI_TOKEN_SAFETY_MARGIN = 120


class GreenInvoiceError(Exception):
    def __init__(self, message: str, status_code: int = 0, error_code: int = 0, raw: dict = None):
        super().__init__(message)
        self.status_code = status_code
        self.error_code = error_code
        self.raw = raw or {}


_cached_token: Optional[str] = None
_cached_token_expires: float = 0


def _get_config():
    from config import GI_BASE_URL, GI_API_KEY_ID, GI_API_SECRET
    if not GI_BASE_URL or not GI_API_KEY_ID or not GI_API_SECRET:
        raise GreenInvoiceError("Green Invoice credentials not configured")
    return GI_BASE_URL, GI_API_KEY_ID, GI_API_SECRET


def _redact(url: str) -> str:
    return url.split("/api/v1")[-1] if "/api/v1" in url else url


GI_TOKEN_GRANT_TYPE = "client_credentials"
GI_EXPIRES_IS_A_TIME_ABOVE = 1_000_000_000
# The address of morning's get-token call, by the host of the API base address (morning's developer docs, 13.12.2026).
GI_TOKEN_URLS = {
    "api.greeninvoice.co.il": "https://api.morning.co/idp/v1/oauth/token",
    "sandbox.d.greeninvoice.co.il": "https://api.sandbox.morning.dev/idp/v1/oauth/token",
}


def _base_host(base_url) -> str:
    """The host of an API base address, in lower case. '' when it has none."""
    if not isinstance(base_url, str):
        return ""
    try:
        return (urlsplit(base_url).hostname or "").lower()
    except ValueError:
        return ""


def _token_url(base_url) -> str:
    """The address of the get-token call for the API base address in GI_BASE_URL: morning serves it
    on another host than the API. '' when the host of base_url is not one of the known ones."""
    return GI_TOKEN_URLS.get(_base_host(base_url), "")


def _token_request_body(key_id: str, secret: str) -> dict:
    """The body of the get-token call (OAuth client credentials)."""
    return {"grant_type": GI_TOKEN_GRANT_TYPE, "client_id": key_id, "client_secret": secret}


def _is_number(value) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def _read_token_response(data, now: float) -> tuple:
    """(token, expires_at) from the answer of the get-token call. The token is read from accessToken (the
    field morning's docs name), else access_token, else token. The expiry is read from expiresAt, else expires:
    a time (seconds since 1970) when it is above GI_EXPIRES_IS_A_TIME_ABOVE and a number of seconds from now
    otherwise; else from expires_in, seconds from now. expires_at is 0 when the answer gives no usable expiry:
    the token is then not kept for the next call."""
    if not isinstance(data, dict):
        return "", 0
    token = data.get("accessToken") or data.get("access_token") or data.get("token")
    if not isinstance(token, str):
        return "", 0
    for key in ("expiresAt", "expires"):
        value = data.get(key)
        if _is_number(value) and value > 0:
            return token, (value if value > GI_EXPIRES_IS_A_TIME_ABOVE else now + value)
    expires_in = data.get("expires_in")
    if _is_number(expires_in) and expires_in > 0:
        return token, now + expires_in
    return token, 0


def _answer_json(resp):
    """The JSON of an answer, or None when it has none. Never raises."""
    try:
        return resp.json()
    except Exception:
        return None


def _auth_refusal_detail(data) -> str:
    """What morning answered when it refused the get-token call, short, for the log."""
    if not isinstance(data, dict):
        return ""
    parts = []
    for key in ("errorCode", "errorMessage", "error", "error_description", "message"):
        value = data.get(key)
        if value is not None and value != "":
            parts.append(f"{key}={str(value)[:120]}")
    return " ".join(parts)


def _answer_fields(data) -> str:
    """The names of the fields of an answer, never their values. For the log."""
    if not isinstance(data, dict):
        return type(data).__name__
    return ",".join(sorted(str(k) for k in data)[:12])


async def get_token() -> str:
    global _cached_token, _cached_token_expires

    if _cached_token and time.time() < _cached_token_expires:
        return _cached_token

    base_url, key_id, secret = _get_config()
    url = _token_url(base_url)
    if not url:
        logger.error("[GI] Auth failed: no token address is known for host %r", _base_host(base_url))
        raise GreenInvoiceError("Auth failed: no token address is known for the host of GI_BASE_URL")
    payload = _token_request_body(key_id, secret)

    async with httpx.AsyncClient(timeout=15) as client:
        try:
            resp = await client.post(url, json=payload)
        except httpx.RequestError as exc:
            logger.error("[GI] Auth request failed: %s", type(exc).__name__)
            raise GreenInvoiceError(f"Auth request failed: {type(exc).__name__}")

    data = _answer_json(resp)
    if not 200 <= resp.status_code < 300:
        detail = _auth_refusal_detail(data).replace(secret, "***")
        logger.error("[GI] Auth failed: status=%d %s", resp.status_code, detail)
        raise GreenInvoiceError(f"Auth failed: {detail}" if detail else "Auth failed", status_code=resp.status_code)

    token, expires_at = _read_token_response(data, time.time())
    if not token:
        fields = _answer_fields(data)
        logger.error("[GI] Auth response missing token: status=%d fields=%s", resp.status_code, fields)
        raise GreenInvoiceError(f"Auth response missing token (fields: {fields})")

    _cached_token = token
    _cached_token_expires = expires_at - GI_TOKEN_SAFETY_MARGIN if expires_at else 0
    logger.info("[GI] Token refreshed, expires in %ds", int(expires_at - time.time()) if expires_at else 0)
    return token


async def _request(method: str, path: str, json_body: dict = None, retry_on_5xx: bool = True) -> dict:
    base_url = _get_config()[0]
    url = f"{base_url}{path}"
    token = await get_token()
    headers = {
        "Authorization": f"Bearer {token}",
        "Content-Type": "application/json",
    }

    async with httpx.AsyncClient(timeout=30) as client:
        for attempt in range(2 if retry_on_5xx else 1):
            try:
                resp = await client.request(method, url, json=json_body, headers=headers)
            except httpx.RequestError as exc:
                logger.error("[GI] Request error %s %s: %s", method, _redact(url), type(exc).__name__)
                raise GreenInvoiceError(f"Request error: {type(exc).__name__}")

            if resp.status_code == 401:
                global _cached_token, _cached_token_expires
                _cached_token = None
                _cached_token_expires = 0
                token = await get_token()
                headers["Authorization"] = f"Bearer {token}"
                continue

            if resp.status_code >= 500 and attempt == 0 and retry_on_5xx:
                logger.warning("[GI] 5xx on %s %s (attempt %d), retrying", method, _redact(url), attempt + 1)
                continue

            break

    data = {}
    try:
        data = resp.json()
    except Exception:
        pass

    if resp.status_code >= 400:
        error_msg = data.get("errorMessage", f"HTTP {resp.status_code}")
        error_code = data.get("errorCode", 0)
        logger.error("[GI] API error %s %s: %d/%d %s", method, _redact(url), resp.status_code, error_code, error_msg)
        raise GreenInvoiceError(error_msg, status_code=resp.status_code, error_code=error_code, raw=data)

    return data


async def search_clients(email: str) -> Optional[dict]:
    result = await _request("POST", "/clients/search", json_body={
        "email": email,
        "page": 1,
        "pageSize": 1,
    })
    items = result.get("items", [])
    if items:
        logger.info("[GI] Client found by email=%s id=%s", email, items[0].get("id", "?"))
        return items[0]
    return None


async def create_client(name: str, email: str, tax_id: str = "") -> dict:
    payload = {
        "name": name,
        "emails": [email] if email else [],
        "country": "IL",
        "active": True,
    }
    if tax_id:
        payload["taxId"] = tax_id
    result = await _request("POST", "/clients", json_body=payload)
    logger.info("[GI] Client created: id=%s name=%s", result.get("id", "?"), name)
    return result


async def create_or_get_client(name: str, email: str, tax_id: str = "") -> str:
    if email:
        existing = await search_clients(email)
        if existing:
            return existing["id"]
    result = await create_client(name, email, tax_id)
    client_id = result.get("id", "")
    if not client_id:
        raise GreenInvoiceError("Client creation returned no id")
    return client_id


async def create_payment_form(
    client_name: str,
    client_email: str,
    description: str,
    amount: float,
    currency: str = "ILS",
    success_url: str = "",
    failure_url: str = "",
    remarks: str = "",
    client_id: str = "",
) -> dict:
    if client_id:
        client_block = {"id": client_id}
    else:
        client_block = {
            "name": client_name,
            "emails": [client_email] if client_email else [],
            "add": True,
        }
    payload = {
        "type": 320,
        "lang": "he",
        "currency": currency,
        "vatType": 0,
        "signed": True,
        "rounding": True,
        "amount": amount,
        "maxPayments": 1,
        "client": client_block,
        "income": [
            {
                "description": description,
                "quantity": 1,
                "price": amount,
                "currency": currency,
                "vatType": 0,
            }
        ],
        "successUrl": success_url,
        "failureUrl": failure_url,
    }
    if remarks:
        payload["remarks"] = remarks

    logger.info("[GI] Creating payment form: amount=%.2f %s client_id=%s client_name=%s",
                amount, currency, client_id or "inline", client_name)
    result = await _request("POST", "/payments/form", json_body=payload)
    logger.info("[GI] Payment form created: url=%s", result.get("url", "<no url>"))
    return result


async def create_document(
    client_name: str,
    client_email: str,
    description: str,
    amount: float,
    currency: str = "ILS",
    remarks: str = "",
    client_id: str = "",
    payment: dict = None,
) -> dict:
    if client_id:
        client_block = {"id": client_id}
        if client_email:
            client_block["emails"] = [client_email]
    else:
        client_block = {
            "name": client_name,
            "emails": [client_email] if client_email else [],
            "add": True,
        }
    payload = {
        "type": 320,
        "lang": "he",
        "currency": currency,
        "vatType": 0,
        "signed": True,
        "rounding": True,
        "client": client_block,
        "income": [
            {
                "description": description,
                "quantity": 1,
                "price": amount,
                "currency": currency,
                "vatType": 1,
            }
        ],
    }
    pay = payment or {}
    pay_date = pay.get('date') or datetime.now(timezone.utc).strftime('%Y-%m-%d')
    payment_entry = {
        "type": 3,
        "price": amount,
        "currency": currency,
        "date": pay_date,
    }
    card_last4 = pay.get('card_last4')
    if isinstance(card_last4, str) and len(card_last4) == 4 and card_last4.isdigit():
        payment_entry["cardNum"] = card_last4
    payload["payment"] = [payment_entry]
    if remarks:
        payload["remarks"] = remarks

    logger.info("[GI] Creating document (type 320): amount=%.2f %s client_id=%s client_name=%s",
                amount, currency, client_id or "inline", client_name)
    logger.info("[GI] Outgoing payload: %s", json.dumps(payload, ensure_ascii=False))
    result = await _request("POST", "/documents", json_body=payload)
    logger.info("[GI] Full response: %s", json.dumps(result, ensure_ascii=False, default=str))
    return result


async def get_document(document_id: str) -> dict:
    logger.info("[GI] Fetching document: %s", document_id)
    return await _request("GET", f"/documents/{document_id}")


async def charge_saved_card(
    client_id: str,
    card_token: str,
    description: str,
    amount: float,
    currency: str = "ILS",
    remarks: str = "",
) -> dict:
    if not card_token:
        raise GreenInvoiceError("No card token available for recurring charge")
    payload = {
        "type": 320,
        "lang": "he",
        "currency": currency,
        "vatType": 0,
        "signed": True,
        "rounding": True,
        "amount": amount,
        "maxPayments": 1,
        "client": {"id": client_id} if client_id else {},
        "income": [
            {
                "description": description,
                "quantity": 1,
                "price": amount,
                "currency": currency,
                "vatType": 0,
            }
        ],
        "payment": [
            {
                "type": 3,
                "cardToken": card_token,
                "price": amount,
                "currency": currency,
            }
        ],
    }
    if remarks:
        payload["remarks"] = remarks

    logger.info("[GI] Charging saved card: amount=%.2f %s client_id=%s", amount, currency, client_id or "none")
    result = await _request("POST", "/documents", json_body=payload)
    logger.info("[GI] Charge completed: doc_id=%s", result.get("id", "<no id>"))
    return result


def compute_payload_hash(payload: dict) -> str:
    import json
    raw = json.dumps(payload, sort_keys=True, ensure_ascii=False)
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()[:16]


def parse_gi_remarks(remarks) -> dict:
    """'org_id=A invoice_id=B tx=C cycle=yearly' -> dict; unknown tokens ignored."""
    parsed = {'org_id': '', 'cycle': 'monthly', 'invoice_id': '', 'tx': ''}
    if not remarks or not isinstance(remarks, str):
        return parsed
    for part in remarks.split():
        key, sep, value = part.partition('=')
        if sep and key in parsed and value:
            parsed[key] = value
    return parsed
