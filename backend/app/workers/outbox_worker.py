import asyncio
from datetime import datetime, timezone
from email.message import EmailMessage
from email.utils import formatdate, make_msgid
import logging
from typing import Any

import aiosmtplib
from pymongo.asynchronous.database import AsyncDatabase

from app.core.config import settings

logger = logging.getLogger("outbox_worker")


def render_email_plaintext(template_name: str, payload: dict[str, Any]) -> str:
    """
    High-deliverability plain-text alternative.
    Spam filters heavily penalize emails that lack a full, matching text/plain body.
    """
    divider = "--------------------------------------------------"
    footer = (
        f"{divider}\n"
        "Medicare Health Clinic\n"
        "100 Medical Plaza, Suite 400\n"
        "Support: support@medicare.local • Phone: (555) 019-2834\n"
        "You received this automated service notice because an appointment was scheduled on Medicare Online Portal."
    )

    if template_name == "booking_confirmed_patient":
        return (
            f"MEDICARE HEALTH - APPOINTMENT CONFIRMATION\n"
            f"{divider}\n\n"
            f"Dear {payload.get('patient_name', 'Patient')},\n\n"
            f"Your clinical consultation has been successfully booked with Medicare Health.\n\n"
            f"APPOINTMENT DETAILS:\n"
            f"• Practitioner: {payload.get('provider_name')}\n"
            f"• Service: {payload.get('service_name')} ({payload.get('duration_minutes', 30)} minutes)\n"
            f"• Date & Time: {payload.get('start_display', payload.get('start_utc'))}\n"
            f"• Reference ID: {payload.get('appointment_id')}\n\n"
            f"Please arrive 10 minutes prior to your scheduled consultation.\n"
            f"If you need to reschedule or cancel, you can manage your visit online.\n\n"
            f"{footer}"
        )

    if template_name == "booking_confirmed_provider":
        return (
            f"MEDICARE HEALTH - NEW PATIENT APPOINTMENT\n"
            f"{divider}\n\n"
            f"Dr. {payload.get('provider_name')},\n\n"
            f"A new patient consultation has been scheduled on your calendar.\n\n"
            f"DETAILS:\n"
            f"• Patient: {payload.get('patient_name')} ({payload.get('patient_email')})\n"
            f"• Service: {payload.get('service_name')} ({payload.get('duration_minutes', 30)} minutes)\n"
            f"• Scheduled Time: {payload.get('start_display', payload.get('start_utc'))}\n"
            f"• Appointment ID: {payload.get('appointment_id')}\n\n"
            f"{footer}"
        )

    if template_name == "booking_cancelled":
        return (
            f"MEDICARE HEALTH - APPOINTMENT CANCELLED\n"
            f"{divider}\n\n"
            f"Dear {payload.get('patient_name', 'Patient')},\n\n"
            f"Your appointment for {payload.get('service_name')} with {payload.get('provider_name')} has been cancelled.\n\n"
            f"Reason: {payload.get('reason', 'Cancelled upon request')}\n"
            f"Reference ID: {payload.get('appointment_id')}\n\n"
            f"You can choose a new appointment time whenever convenient via the Medicare portal.\n\n"
            f"{footer}"
        )

    return (
        f"MEDICARE HEALTH - APPOINTMENT UPDATE\n"
        f"{divider}\n\n"
        f"{payload.get('message', 'Your appointment status has been updated.')}\n\n"
        f"{footer}"
    )


def render_email_html(template_name: str, payload: dict[str, Any]) -> str:
    """
    Spam-optimized, CAN-SPAM / GDPR compliant HTML template.
    Features:
    - High text-to-code ratio
    - Light-mode forced color scheme meta tags (prevents broken dark-mode color inversion)
    - Valid table layout with role="presentation"
    - Visible physical clinic address, support email, and sender explanation in footer
    """
    brand_color = "#1F6254"
    brand_dark = "#0D332A"
    bg_color = "#F4F7F6"
    card_bg = "#FFFFFF"
    text_color = "#1F2937"
    muted_color = "#6B7280"

    content = ""

    if template_name == "booking_confirmed_patient":
        content = f"""
        <h2 style="color: {brand_dark}; margin: 0 0 16px; font-size: 20px; font-weight: 700;">Appointment Confirmed</h2>
        <p style="color: {text_color}; font-size: 14.5px; line-height: 1.6; margin: 0 0 12px;">
            Dear <strong>{payload.get('patient_name', 'Patient')}</strong>,
        </p>
        <p style="color: {text_color}; font-size: 14.5px; line-height: 1.6; margin: 0 0 20px;">
            Your clinical consultation has been confirmed with <strong>Medicare Health</strong>. Please review your visit details below:
        </p>

        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color: {bg_color}; border-left: 4px solid {brand_color}; border-radius: 6px; margin: 0 0 22px; padding: 18px 20px;">
            <tr>
                <td style="padding: 6px 0; color: {muted_color}; font-size: 13.5px; width: 120px;">Practitioner:</td>
                <td style="padding: 6px 0; color: {text_color}; font-size: 14px; font-weight: 600;">{payload.get('provider_name')}</td>
            </tr>
            <tr>
                <td style="padding: 6px 0; color: {muted_color}; font-size: 13.5px;">Service:</td>
                <td style="padding: 6px 0; color: {text_color}; font-size: 14px; font-weight: 600;">{payload.get('service_name')} ({payload.get('duration_minutes', 30)} mins)</td>
            </tr>
            <tr>
                <td style="padding: 6px 0; color: {muted_color}; font-size: 13.5px;">Date & Time:</td>
                <td style="padding: 6px 0; color: {brand_color}; font-size: 14.5px; font-weight: 700;">{payload.get('start_display', payload.get('start_utc'))}</td>
            </tr>
            <tr>
                <td style="padding: 6px 0; color: {muted_color}; font-size: 13.5px;">Reference ID:</td>
                <td style="padding: 6px 0; color: {muted_color}; font-size: 12px; font-family: 'Courier New', Courier, monospace;">{payload.get('appointment_id')}</td>
            </tr>
        </table>

        <p style="color: {muted_color}; font-size: 13px; line-height: 1.6; margin: 0;">
            Please arrive 10 minutes prior to your scheduled consultation. If you need to make changes or cancel, you can manage your booking through your patient portal.
        </p>
        """

    elif template_name == "booking_confirmed_provider":
        content = f"""
        <h2 style="color: {brand_dark}; margin: 0 0 16px; font-size: 20px; font-weight: 700;">New Patient Appointment</h2>
        <p style="color: {text_color}; font-size: 14.5px; line-height: 1.6; margin: 0 0 12px;">
            Dr. <strong>{payload.get('provider_name')}</strong>,
        </p>
        <p style="color: {text_color}; font-size: 14.5px; line-height: 1.6; margin: 0 0 20px;">
            A new consultation has been booked on your calendar:
        </p>

        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color: {bg_color}; border-left: 4px solid {brand_color}; border-radius: 6px; margin: 0 0 22px; padding: 18px 20px;">
            <tr>
                <td style="padding: 6px 0; color: {muted_color}; font-size: 13.5px; width: 120px;">Patient:</td>
                <td style="padding: 6px 0; color: {text_color}; font-size: 14px; font-weight: 600;">{payload.get('patient_name')} ({payload.get('patient_email')})</td>
            </tr>
            <tr>
                <td style="padding: 6px 0; color: {muted_color}; font-size: 13.5px;">Service:</td>
                <td style="padding: 6px 0; color: {text_color}; font-size: 14px; font-weight: 600;">{payload.get('service_name')} ({payload.get('duration_minutes', 30)} mins)</td>
            </tr>
            <tr>
                <td style="padding: 6px 0; color: {muted_color}; font-size: 13.5px;">Scheduled Time:</td>
                <td style="padding: 6px 0; color: {brand_color}; font-size: 14.5px; font-weight: 700;">{payload.get('start_display', payload.get('start_utc'))}</td>
            </tr>
            <tr>
                <td style="padding: 6px 0; color: {muted_color}; font-size: 13.5px;">Appointment ID:</td>
                <td style="padding: 6px 0; color: {muted_color}; font-size: 12px; font-family: 'Courier New', Courier, monospace;">{payload.get('appointment_id')}</td>
            </tr>
        </table>
        """

    elif template_name == "booking_cancelled":
        content = f"""
        <h2 style="color: #991B1B; margin: 0 0 16px; font-size: 20px; font-weight: 700;">Appointment Cancelled</h2>
        <p style="color: {text_color}; font-size: 14.5px; line-height: 1.6; margin: 0 0 12px;">
            Dear <strong>{payload.get('patient_name', 'Patient')}</strong>,
        </p>
        <p style="color: {text_color}; font-size: 14.5px; line-height: 1.6; margin: 0 0 16px;">
            Your scheduled appointment for <strong>{payload.get('service_name')}</strong> with <strong>{payload.get('provider_name')}</strong> has been cancelled.
        </p>

        <div style="background-color: #FEF2F2; border-left: 4px solid #DC2626; padding: 14px 18px; border-radius: 6px; margin: 0 0 20px; color: #991B1B; font-size: 13.5px;">
            <strong>Reason for Cancellation:</strong> {payload.get('reason', 'Cancelled upon request')}
        </div>

        <p style="color: {muted_color}; font-size: 13px; line-height: 1.6; margin: 0;">
            You can visit the Medicare portal at any time to choose another time or practitioner.
        </p>
        """

    else:
        content = f"""
        <h2 style="color: {brand_dark}; margin: 0 0 16px; font-size: 20px; font-weight: 700;">Appointment Update</h2>
        <p style="color: {text_color}; font-size: 14.5px; line-height: 1.6;">{payload.get('message', 'Your appointment status has been updated.')}</p>
        """

    return f"""<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta name="color-scheme" content="light">
    <meta name="supported-color-schemes" content="light">
    <title>Medicare Notification</title>
</head>
<body style="margin: 0; padding: 24px; background-color: {bg_color}; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; -webkit-font-smoothing: antialiased; -moz-osx-font-smoothing: grayscale;">
    <table role="presentation" align="center" border="0" cellpadding="0" cellspacing="0" width="100%" style="max-width: 580px; margin: 0 auto; background-color: {card_bg}; border-radius: 8px; overflow: hidden; border: 1px solid #E5E7EB; box-shadow: 0 1px 3px rgba(0,0,0,0.06);">
        <!-- Header -->
        <tr>
            <td style="padding: 22px 32px; background-color: {brand_color}; text-align: left;">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                    <tr>
                        <td style="color: #FFFFFF; font-size: 19px; font-weight: 700; letter-spacing: 0.5px;">
                            MEDICARE
                            <span style="color: rgba(255,255,255,0.75); font-size: 13px; font-weight: 400; margin-left: 8px;">Clinical Care</span>
                        </td>
                    </tr>
                </table>
            </td>
        </tr>
        <!-- Main Content -->
        <tr>
            <td style="padding: 32px 32px 28px;">
                {content}
            </td>
        </tr>
        <!-- Anti-Spam / CAN-SPAM Compliant Footer -->
        <tr>
            <td style="padding: 20px 32px; background-color: #F9FAFB; border-top: 1px solid #E5E7EB; text-align: center;">
                <p style="margin: 0 0 6px; font-size: 12px; font-weight: 600; color: {text_color};">
                    Medicare Health System
                </p>
                <p style="margin: 0 0 6px; font-size: 11.5px; color: {muted_color}; line-height: 1.4;">
                    100 Medical Plaza, Suite 400 • Medical Services District<br>
                    Support: <a href="mailto:support@medicare.local" style="color: {brand_color}; text-decoration: none;">support@medicare.local</a> • Phone: (555) 019-2834
                </p>
                <p style="margin: 6px 0 0; font-size: 11px; color: #9CA3AF; line-height: 1.3;">
                    You received this automated transaction notice because an appointment was scheduled on the Medicare Online Portal.
                </p>
            </td>
        </tr>
    </table>
</body>
</html>"""


async def send_email(to_email: str, subject: str, template_name: str, payload: dict[str, Any]) -> None:
    if not settings.smtp_user or not settings.smtp_password:
        logger.warning("SMTP credentials not configured. Skipping email send to %s", to_email)
        return

    pwd = settings.smtp_password.get_secret_value()

    msg = EmailMessage()
    from_addr = settings.smtp_from_email or settings.smtp_user
    domain = from_addr.split("@")[-1] if "@" in from_addr else "gmail.com"

    # RFC Anti-Spam Headers
    msg["Message-ID"] = make_msgid(domain=domain)
    msg["Date"] = formatdate(localtime=True)
    msg["From"] = f"{settings.smtp_from_name} <{from_addr}>"
    msg["To"] = to_email
    msg["Reply-To"] = from_addr
    msg["Subject"] = subject
    msg["Auto-Submitted"] = "auto-generated"  # RFC 3834 transactional header
    msg["X-Auto-Response-Suppress"] = "All"
    msg["Precedence"] = "bulk"

    # 1. Plain text alternative (critical for spam score)
    plain_text = render_email_plaintext(template_name, payload)
    msg.set_content(plain_text)

    # 2. Rich HTML alternative
    html_content = render_email_html(template_name, payload)
    msg.add_alternative(html_content, subtype="html")

    await aiosmtplib.send(
        msg,
        hostname=settings.smtp_host,
        port=settings.smtp_port,
        username=settings.smtp_user,
        password=pwd,
        start_tls=True,
        timeout=15,
    )


async def process_outbox_batch(db: AsyncDatabase[Any]) -> int:
    cursor = db.email_outbox.find({"status": "pending"}).sort("created_at", 1).limit(10)
    records = [row async for row in cursor]
    if not records:
        return 0

    processed = 0
    now = datetime.now(timezone.utc)

    for record in records:
        record_id = record["_id"]
        to_email = record.get("to")
        subject = record.get("subject", "Medicare Notification")
        template_name = record.get("template", "general")
        payload = record.get("payload", {})

        if not to_email:
            await db.email_outbox.update_one({"_id": record_id}, {"$set": {"status": "failed", "error": "Missing recipient email"}})
            continue

        try:
            await send_email(to_email, subject, template_name, payload)
            await db.email_outbox.update_one(
                {"_id": record_id},
                {"$set": {"status": "sent", "sent_at": now}},
            )
            logger.info("Email delivered to %s (Subject: %s)", to_email, subject)
            processed += 1
        except Exception as exc:
            attempts = record.get("attempts", 0) + 1
            new_status = "failed" if attempts >= 3 else "pending"
            await db.email_outbox.update_one(
                {"_id": record_id},
                {"$set": {"attempts": attempts, "status": new_status, "error": str(exc), "last_attempt_at": now}},
            )
            logger.error("Failed to send email to %s (attempt %d): %s", to_email, attempts, exc)

    return processed


async def run_outbox_loop(db: AsyncDatabase[Any]) -> None:
    logger.info("Email outbox worker loop started.")
    while True:
        try:
            await process_outbox_batch(db)
        except asyncio.CancelledError:
            logger.info("Email outbox loop cancelled.")
            break
        except Exception as exc:
            logger.error("Error in email outbox loop: %s", exc)
        await asyncio.sleep(4)


async def run_worker() -> None:
    from pymongo import AsyncMongoClient

    uri = settings.mongo_uri.get_secret_value()
    client_kwargs: dict[str, Any] = {
        "serverSelectionTimeoutMS": 6000,
        "connectTimeoutMS": 6000,
    }
    if "mongodb+srv" in uri or "ssl=true" in uri.lower() or "tls=true" in uri.lower():
        try:
            import certifi

            client_kwargs["tlsCAFile"] = certifi.where()
        except ImportError:
            logger.info("certifi not installed; using system CA certificates for MongoDB TLS.")

    mongo = AsyncMongoClient(uri, **client_kwargs)
    db = mongo[settings.mongo_db]
    logger.info("Starting standalone outbox worker for DB: %s", settings.mongo_db)
    try:
        await run_outbox_loop(db)
    finally:
        await mongo.close()


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    asyncio.run(run_worker())
