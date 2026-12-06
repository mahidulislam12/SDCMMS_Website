import datetime
import random
import secrets

from django.db import transaction
from django.utils import timezone
from rest_framework.decorators import api_view
from rest_framework.response import Response

from .auth_utils import hash_password, log_audit, require_auth, verify_password
from .helpers import serialize_user
from .models import CampusUser, PasswordResetRequest


def _find_active_account(email: str, inst_id: str):
    email_clean = (email or "").strip().lower()
    id_clean = (inst_id or "").strip()
    if not email_clean or not id_clean:
        return None
    return CampusUser.objects.filter(
        official_email=email_clean,
        institutional_id__iexact=id_clean,
        is_active=True,
    ).first()


@api_view(["POST"])
def forgot_password_lookup(request):
    """Verify Institutional Email + ID match and report available recovery options."""
    user = _find_active_account(request.data.get("official_email"), request.data.get("institutional_id"))
    if not user:
        return Response({"error": "No active institutional account matches that Email and Institutional ID."}, status=404)

    pending_req = PasswordResetRequest.objects.filter(user=user, status="PENDING_ADMIN").first()
    approved_req = PasswordResetRequest.objects.filter(
        user=user, status="APPROVED_CODE", expires_at__gt=timezone.now()
    ).first()

    return Response({
        "matched": True,
        "has_security_question": bool(user.security_question and user.security_answer_hash),
        "security_question": user.security_question if (user.security_question and user.security_answer_hash) else "",
        "pending_request_code": pending_req.request_code if pending_req else None,
        "has_approved_code": bool(approved_req),
    })


@api_view(["POST"])
def forgot_password_verify_question(request):
    """Instant self-service password reset after verifying bcrypt-hashed personal security answer."""
    user = _find_active_account(request.data.get("official_email"), request.data.get("institutional_id"))
    if not user:
        return Response({"error": "Matching active account not found."}, status=404)
    if not user.security_question or not user.security_answer_hash:
        return Response({"error": "Security question is not configured for this account. Please submit a CITS Admin reset request."}, status=400)

    answer = (request.data.get("security_answer") or "").strip().lower()
    new_pw = request.data.get("new_password") or ""
    if not answer or len(new_pw) < 6:
        return Response({"error": "Provide your security answer and a new password (minimum 6 characters)."}, status=400)

    if not verify_password(answer, user.security_answer_hash):
        log_audit(user, "FAILED_SECURITY_RESET", "CampusUser", f"Incorrect security answer for {user.institutional_id}")
        return Response({"error": "Security answer does not match our records."}, status=401)

    with transaction.atomic():
        user.password_hash = hash_password(new_pw)
        user.save(update_fields=["password_hash"])
        PasswordResetRequest.objects.filter(
            user=user, status__in=["PENDING_ADMIN", "APPROVED_CODE"]
        ).update(status="COMPLETED")
        log_audit(user, "SELF_PASSWORD_RESET", "CampusUser", f"{user.institutional_id} reset password via security question")

    return Response({"reset": True, "message": "Password reset successfully! You can now sign in with your new password."})


@api_view(["POST"])
def forgot_password_request_admin(request):
    """Create a CITS / Central Administration password reset ticket when self-recovery is unavailable."""
    user = _find_active_account(request.data.get("official_email"), request.data.get("institutional_id"))
    if not user:
        return Response({"error": "Matching active account not found."}, status=404)

    existing = PasswordResetRequest.objects.filter(user=user, status="PENDING_ADMIN").first()
    if existing:
        return Response({
            "request_code": existing.request_code,
            "message": f"Existing reset request {existing.request_code} is already awaiting Central Administration approval.",
        })

    for _ in range(10):
        code = f"RST-{random.randint(1000, 9999)}"
        if not PasswordResetRequest.objects.filter(request_code=code).exists():
            break

    note = (request.data.get("reason_note") or "User requested password reset from Login Portal").strip()
    req = PasswordResetRequest.objects.create(
        request_code=code,
        user=user,
        reason_note=note,
        status="PENDING_ADMIN",
    )
    log_audit(user, "PASSWORD_RESET_REQUESTED", "PasswordResetRequest", f"{code} for {user.institutional_id} ({user.role})")
    return Response({
        "request_code": req.request_code,
        "message": f"Reset request {req.request_code} submitted! Obtain the 6-digit Reset Code from Central Administration (admin@iub.edu.bd).",
    }, status=201)


@api_view(["POST"])
def forgot_password_redeem_code(request):
    """Complete password reset using an Admin-approved one-time 6-digit verification code."""
    user = _find_active_account(request.data.get("official_email"), request.data.get("institutional_id"))
    if not user:
        return Response({"error": "Matching active account not found."}, status=404)

    reset_code = (request.data.get("reset_code") or "").strip()
    new_pw = request.data.get("new_password") or ""
    if not reset_code or len(new_pw) < 6:
        return Response({"error": "6-digit Reset Code and a new password (minimum 6 characters) are required."}, status=400)

    req = PasswordResetRequest.objects.filter(
        user=user, status="APPROVED_CODE", expires_at__gt=timezone.now()
    ).first()
    if not req or not req.otp_hash:
        return Response({"error": "No valid or unexpired Admin Reset Code found for this account."}, status=404)

    if req.failed_attempts >= 5:
        req.status = "REJECTED"
        req.save(update_fields=["status"])
        return Response({"error": "Too many incorrect attempts. Reset request locked; please submit a new request."}, status=429)

    if not verify_password(reset_code, req.otp_hash):
        req.failed_attempts += 1
        if req.failed_attempts >= 5:
            req.status = "REJECTED"
        req.save(update_fields=["failed_attempts", "status"])
        return Response({"error": "Invalid 6-digit Reset Code."}, status=401)

    with transaction.atomic():
        user.password_hash = hash_password(new_pw)
        user.save(update_fields=["password_hash"])
        req.status = "COMPLETED"
        req.otp_hash = ""
        req.save(update_fields=["status", "otp_hash"])
        log_audit(user, "OTP_PASSWORD_RESET", "PasswordResetRequest", f"{req.request_code} completed for {user.institutional_id}")

    return Response({"reset": True, "message": "Password reset successfully! Please sign in with your new password."})


@api_view(["POST"])
@require_auth()
def account_security_update(request):
    """Allow an authenticated user to change their password or configure recovery security question."""
    user = request.campus_user
    data = request.data
    updated_parts = []

    if data.get("new_password"):
        cur_pw = data.get("current_password") or ""
        if not verify_password(cur_pw, user.password_hash):
            return Response({"error": "Current password is incorrect."}, status=401)
        if len(str(data["new_password"])) < 6:
            return Response({"error": "New password must be at least 6 characters."}, status=400)
        user.password_hash = hash_password(str(data["new_password"]))
        updated_parts.append("password")

    if data.get("security_question") and data.get("security_answer"):
        q_clean = str(data["security_question"]).strip()
        a_clean = str(data["security_answer"]).strip().lower()
        if len(a_clean) < 2:
            return Response({"error": "Security answer must be at least 2 characters."}, status=400)
        user.security_question = q_clean
        user.security_answer_hash = hash_password(a_clean)
        updated_parts.append("security_question")

    if not updated_parts:
        return Response({"error": "Provide current & new password or a security question & answer."}, status=400)

    user.save()
    log_audit(user, "UPDATE_ACCOUNT_SECURITY", "CampusUser", f"Updated {', '.join(updated_parts)} for {user.institutional_id}")
    return Response({"user": serialize_user(user), "updated": updated_parts})


@api_view(["GET"])
@require_auth(["ADMIN"])
def admin_password_resets_list(request):
    """List CITS / Administration password reset queue."""
    qs = PasswordResetRequest.objects.select_related("user", "approved_by").all()
    items = []
    for r in qs:
        items.append({
            "id": str(r.id),
            "request_code": r.request_code,
            "user_id": str(r.user.id),
            "institutional_id": r.user.institutional_id,
            "full_name": r.user.full_name,
            "official_email": r.user.official_email,
            "role": r.user.role,
            "reason_note": r.reason_note,
            "status": r.status,
            "approved_by": r.approved_by.full_name if r.approved_by else None,
            "expires_at": r.expires_at.isoformat() if r.expires_at else None,
            "created_at": r.created_at.isoformat(),
        })
    return Response({"resets": items})


@api_view(["POST"])
@require_auth(["ADMIN"])
def admin_password_reset_action(request, req_id):
    """Approve (issuing a 30-min 6-digit OTP) or Reject a pending password reset request."""
    req = PasswordResetRequest.objects.select_related("user").filter(id=req_id).first()
    if not req:
        return Response({"error": "Password reset request not found."}, status=404)

    decision = (request.data.get("decision") or "APPROVE").upper()
    if decision == "REJECT":
        req.status = "REJECTED"
        req.approved_by = request.campus_user
        req.save(update_fields=["status", "approved_by"])
        log_audit(request.campus_user, "ADMIN_REJECT_RESET", "PasswordResetRequest", f"Rejected {req.request_code}")
        return Response({"status": req.status})

    code = str(secrets.randbelow(900000) + 100000)
    req.otp_hash = hash_password(code)
    req.status = "APPROVED_CODE"
    req.failed_attempts = 0
    req.approved_by = request.campus_user
    req.expires_at = timezone.now() + datetime.timedelta(minutes=30)
    req.save()

    log_audit(
        request.campus_user,
        "ADMIN_ISSUE_RESET_CODE",
        "PasswordResetRequest",
        f"Issued 30-min one-time reset code for {req.request_code} ({req.user.institutional_id})",
    )
    return Response({
        "status": req.status,
        "request_code": req.request_code,
        "reset_code": code,
        "expires_at": req.expires_at.isoformat(),
    })
