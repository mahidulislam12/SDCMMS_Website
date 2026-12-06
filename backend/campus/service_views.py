import random
from django.utils import timezone
from rest_framework.decorators import api_view
from rest_framework.response import Response

from .auth_utils import log_audit, require_auth
from .models import CampusServiceRequest


def _serialize_service(req: CampusServiceRequest):
    return {
        "id": str(req.id),
        "request_code": req.request_code,
        "requester_id": req.requester.institutional_id,
        "requester_name": req.requester.full_name,
        "requester_role": req.requester.role,
        "service_type": req.service_type,
        "subject": req.subject,
        "details": req.details,
        "status": req.status,
        "admin_remarks": req.admin_remarks,
        "reviewed_by": req.reviewed_by.full_name if req.reviewed_by else None,
        "created_at": req.created_at.isoformat(),
        "updated_at": req.updated_at.isoformat(),
    }


@api_view(["GET", "POST"])
@require_auth()
def service_requests_view(request):
    """List or file registrar, transcript, ID card, transport, hostel, waiver, or leave requests."""
    user = request.campus_user
    if request.method == "GET":
        qs = CampusServiceRequest.objects.select_related("requester", "reviewed_by").all()
        if user.role in ("STUDENT", "FACULTY"):
            qs = qs.filter(requester=user)
        return Response({"requests": [_serialize_service(r) for r in qs]})

    service_type = request.data.get("service_type") or "OFFICIAL_TRANSCRIPT"
    subject = (request.data.get("subject") or "").strip()
    details = (request.data.get("details") or "").strip()
    if not subject or not details:
        return Response({"error": "Request subject and details are required."}, status=400)

    for _ in range(10):
        code = f"SRV-{random.randint(1000, 9999)}"
        if not CampusServiceRequest.objects.filter(request_code=code).exists():
            break

    srv = CampusServiceRequest.objects.create(
        request_code=code,
        requester=user,
        service_type=service_type,
        subject=subject,
        details=details,
    )
    log_audit(user, "CREATE_SERVICE_REQUEST", "CampusServiceRequest", f"{code} ({service_type}): {subject}")
    return Response({"request": _serialize_service(srv)}, status=201)


@api_view(["POST"])
@require_auth(["ADMIN", "EXAM_OFFICE", "FINANCE_OFFICER", "FACILITY_STAFF"])
def service_request_action(request, req_id):
    """Review, approve, complete, or reject a university campus service request."""
    try:
        srv = CampusServiceRequest.objects.select_related("requester", "reviewed_by").get(id=req_id)
    except CampusServiceRequest.DoesNotExist:
        return Response({"error": "Service request not found."}, status=404)

    next_status = (request.data.get("status") or "APPROVED").upper()
    valid = {"UNDER_REVIEW", "APPROVED", "COMPLETED", "REJECTED"}
    if next_status not in valid:
        return Response({"error": f"Invalid status. Choose from {', '.join(sorted(valid))}."}, status=400)

    srv.status = next_status
    srv.admin_remarks = (request.data.get("admin_remarks") or "").strip()
    srv.reviewed_by = request.campus_user
    srv.updated_at = timezone.now()
    srv.save()

    log_audit(
        request.campus_user,
        f"SERVICE_{next_status}",
        "CampusServiceRequest",
        f"{srv.request_code} -> {next_status}",
    )
    return Response({"request": _serialize_service(srv)})
