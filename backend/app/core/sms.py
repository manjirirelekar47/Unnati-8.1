"""SMS OTP dispatch and verification providers for UNNATI."""

from __future__ import annotations

from dataclasses import dataclass

import httpx

from app.core.config import get_settings


class SmsDeliveryError(RuntimeError):
    """Raised when an external SMS provider rejects or fails to send an OTP."""


@dataclass(frozen=True)
class SmsDispatchResult:
    provider: str
    sent: bool
    external_sid: str | None = None
    uses_provider_verify: bool = False


def normalize_indian_mobile(raw: str) -> tuple[str, str]:
    """Normalize a 10-digit Indian mobile number into (E.164 '+91XXXXXXXXXX', 10-digit)."""
    digits = "".join(ch for ch in (raw or "") if ch.isdigit())
    if len(digits) == 12 and digits.startswith("91"):
        digits = digits[2:]
    elif len(digits) == 11 and digits.startswith("0"):
        digits = digits[1:]
    if len(digits) != 10 or digits[0] not in {"6", "7", "8", "9"}:
        raise ValueError(
            "Please enter a valid 10-digit Indian mobile number (e.g. 9823011223 or +91 9823011223)."
        )
    return f"+91{digits}", digits


def mask_mobile_number(mobile_e164: str) -> str:
    """Return a masked display string such as '+91******1223'."""
    if len(mobile_e164) >= 6:
        return f"{mobile_e164[:3]}******{mobile_e164[-4:]}"
    return "******"


def build_web_otp_message(otp_code: str, app_domain: str) -> str:
    """Format an OTP SMS compatible with Chrome/Safari WebOTP auto-fill."""
    clean_domain = app_domain.strip().removeprefix("https://").removeprefix("http://").split("/")[0]
    base = f"Your UNNATI login OTP is {otp_code}. Valid for 5 minutes."
    if clean_domain:
        return f"{base}\n\n@{clean_domain} #{otp_code}"
    return base


def send_otp_sms(*, mobile_e164: str, mobile_10: str, otp_code: str) -> SmsDispatchResult:
    """Send an OTP via the configured SMS provider (Twilio, MSG91, Fast2SMS, or mock)."""
    settings = get_settings()
    provider = settings.sms_provider

    if provider == "mock":
        return SmsDispatchResult(provider="mock", sent=True, external_sid="mock-sms")

    if provider == "twilio":
        if not settings.twilio_account_sid or not settings.twilio_auth_token:
            raise SmsDeliveryError("Twilio credentials are not configured.")
        if settings.twilio_verify_service_sid:
            url = (
                f"https://verify.twilio.com/v2/Services/"
                f"{settings.twilio_verify_service_sid}/Verifications"
            )
            res = httpx.post(
                url,
                data={"To": mobile_e164, "Channel": "sms"},
                auth=(settings.twilio_account_sid, settings.twilio_auth_token),
                timeout=10.0,
            )
            if res.status_code >= 400:
                raise SmsDeliveryError(f"Twilio Verify failed ({res.status_code}): {res.text}")
            body = res.json()
            return SmsDispatchResult(
                provider="twilio_verify",
                sent=True,
                external_sid=body.get("sid"),
                uses_provider_verify=True,
            )
        if not settings.twilio_from_number:
            raise SmsDeliveryError("TWILIO_FROM_NUMBER or TWILIO_VERIFY_SERVICE_SID is required.")
        url = f"https://api.twilio.com/2010-04-01/Accounts/{settings.twilio_account_sid}/Messages.json"
        res = httpx.post(
            url,
            data={
                "To": mobile_e164,
                "From": settings.twilio_from_number,
                "Body": build_web_otp_message(otp_code, settings.otp_app_domain),
            },
            auth=(settings.twilio_account_sid, settings.twilio_auth_token),
            timeout=10.0,
        )
        if res.status_code >= 400:
            raise SmsDeliveryError(f"Twilio SMS failed ({res.status_code}): {res.text}")
        body = res.json()
        return SmsDispatchResult(provider="twilio", sent=True, external_sid=body.get("sid"))

    if provider == "msg91":
        if not settings.msg91_auth_key or not settings.msg91_template_id:
            raise SmsDeliveryError("MSG91_AUTH_KEY and MSG91_TEMPLATE_ID are required.")
        res = httpx.post(
            "https://control.msg91.com/api/v5/otp",
            params={
                "template_id": settings.msg91_template_id,
                "mobile": f"91{mobile_10}",
                "otp": otp_code,
            },
            headers={"authkey": settings.msg91_auth_key, "Content-Type": "application/json"},
            json={"OTP": otp_code},
            timeout=10.0,
        )
        if res.status_code >= 400:
            raise SmsDeliveryError(f"MSG91 OTP failed ({res.status_code}): {res.text}")
        body = res.json()
        return SmsDispatchResult(
            provider="msg91",
            sent=True,
            external_sid=str(body.get("request_id") or ""),
        )

    if provider == "fast2sms":
        if not settings.fast2sms_api_key:
            raise SmsDeliveryError("FAST2SMS_API_KEY is required.")
        res = httpx.post(
            "https://www.fast2sms.com/dev/bulkV2",
            headers={
                "authorization": settings.fast2sms_api_key,
                "Content-Type": "application/json",
            },
            json={
                "route": "otp",
                "variables_values": otp_code,
                "numbers": mobile_10,
            },
            timeout=10.0,
        )
        if res.status_code >= 400:
            raise SmsDeliveryError(f"Fast2SMS OTP failed ({res.status_code}): {res.text}")
        body = res.json()
        if body.get("return") is False:
            raise SmsDeliveryError(f"Fast2SMS rejected OTP: {body.get('message')}")
        return SmsDispatchResult(
            provider="fast2sms",
            sent=True,
            external_sid=str(body.get("request_id") or ""),
        )

    raise SmsDeliveryError(f"Unsupported SMS_PROVIDER: {provider!r}")


def verify_twilio_service_otp(*, mobile_e164: str, otp_code: str) -> bool:
    """Verify an OTP code via Twilio Verify when TWILIO_VERIFY_SERVICE_SID is active."""
    settings = get_settings()
    url = (
        f"https://verify.twilio.com/v2/Services/"
        f"{settings.twilio_verify_service_sid}/VerificationCheck"
    )
    res = httpx.post(
        url,
        data={"To": mobile_e164, "Code": otp_code},
        auth=(settings.twilio_account_sid, settings.twilio_auth_token),
        timeout=10.0,
    )
    if res.status_code >= 400:
        return False
    body = res.json()
    return str(body.get("status") or "").lower() == "approved"
