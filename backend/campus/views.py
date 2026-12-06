import datetime
import json
import os
import random
import string
import uuid
from decimal import Decimal

from django.conf import settings
from django.db import connection, transaction
from django.db.models import Avg, Count, Q
from django.utils import timezone
from rest_framework.decorators import api_view
from rest_framework.response import Response

from .auth_utils import hash_password, issue_jwt, log_audit, require_auth, verify_password
from .helpers import (
    compute_admit_clearance_for_student,
    compute_letter_grade,
    enroll_student_with_grade,
    get_student_financial_summary,
    get_student_gpa_summary,
    issue_semester_tuition_invoice,
    provision_starter_section_for_faculty,
    recompute_student_cgpa,
    serialize_user,
    sync_student_tuition_invoice,
)
from .models import (
    AssignmentSubmission,
    AttendanceRecord,
    AttendanceSession,
    AuditLog,
    BudgetExpense,
    CampusNotice,
    CampusServiceRequest,
    CampusUser,
    Classroom,
    CourseMaterial,
    CourseSection,
    Department,
    Enrollment,
    ExamSchedule,
    FeeInvoice,
    GradeRecord,
    LibraryLoan,
    LibraryResource,
    MaintenanceTicket,
    RoomBooking,
)


@api_view(["GET"])
def health_check(request):
    try:
        with connection.cursor() as cur:
            cur.execute("SELECT VERSION()")
            db_ver = cur.fetchone()[0]
        return Response({
            "status": "online",
            "system": "SDCMMS API (Django + XAMPP MySQL)",
            "mysql_version": db_ver,
            "database": settings.DATABASES["default"]["NAME"],
        })
    except Exception as exc:
        return Response({"status": "db_error", "detail": str(exc)}, status=500)


# ============================================================
# 1. AUTH & USER MANAGEMENT
# ============================================================
@api_view(["POST"])
def auth_login(request):
    email = (request.data.get("email") or "").strip().lower()
    password = request.data.get("password") or ""
    if not email or not password:
        return Response({"error": "Email and password are required."}, status=400)
    try:
        user = CampusUser.objects.get(official_email=email, is_active=True)
    except CampusUser.DoesNotExist:
        return Response({"error": "Invalid institutional credentials or suspended account."}, status=401)
    if not verify_password(password, user.password_hash):
        return Response({"error": "Invalid institutional credentials."}, status=401)
    token = issue_jwt(user)
    log_audit(user, "USER_LOGIN", "CampusUser", f"Authenticated session issued for role={user.role}")
    return Response({"token": token, "user": serialize_user(user)})


@api_view(["POST"])
def auth_register(request):
    full_name = (request.data.get("full_name") or "").strip()
    email = (request.data.get("official_email") or "").strip().lower()
    password = request.data.get("password") or ""
    inst_id = (request.data.get("institutional_id") or "").strip()
    department = (request.data.get("department") or "CSE").strip().upper()
    role = request.data.get("role") or "STUDENT"

    if not full_name or not email or not password or not inst_id:
        return Response({"error": "Full name, official email, institutional ID, and password are required."}, status=400)
    if role not in {"STUDENT", "FACULTY", "EXAM_OFFICE", "FINANCE_OFFICER", "FACILITY_STAFF"}:
        role = "STUDENT"
    if CampusUser.objects.filter(Q(official_email=email) | Q(institutional_id=inst_id)).exists():
        return Response({"error": "Email or Institutional ID already registered."}, status=409)

    designation_map = {
        "FACULTY": "Faculty Member",
        "EXAM_OFFICE": "Exam Controller Officer",
        "FINANCE_OFFICER": "Finance & Accounts Officer",
        "FACILITY_STAFF": "Facility & Library Coordinator",
        "STUDENT": "",
    }
    with transaction.atomic():
        sec_q = (request.data.get("security_question") or "").strip()
        sec_a = (request.data.get("security_answer") or "").strip().lower()
        user = CampusUser.objects.create(
            full_name=full_name,
            official_email=email,
            password_hash=hash_password(password),
            role=role,
            institutional_id=inst_id,
            department=department,
            program=(request.data.get("program") or "").strip(),
            security_question=sec_q if (sec_q and sec_a) else "",
            security_answer_hash=hash_password(sec_a) if (sec_q and sec_a) else "",
            current_cgpa=Decimal("0.00"),
            designation=designation_map.get(role, ""),
        )
        if role == "STUDENT":
            for sec in CourseSection.objects.all()[:2]:
                enroll_student_with_grade(user, sec)
            issue_semester_tuition_invoice(user, semester="Current Term", created_by=user)
        elif role == "FACULTY":
            provision_starter_section_for_faculty(user)
        log_audit(user, "USER_REGISTER", "CampusUser", f"Registered new {role} account ({inst_id})")
    return Response({"token": issue_jwt(user), "user": serialize_user(user)}, status=201)


@api_view(["GET"])
@require_auth()
def auth_me(request):
    return Response({"user": serialize_user(request.campus_user)})


@api_view(["GET"])
@require_auth(["ADMIN", "FACULTY", "EXAM_OFFICE", "FINANCE_OFFICER", "FACILITY_STAFF"])
def list_users(request):
    role_filter = request.GET.get("role")
    qs = CampusUser.objects.all()
    if role_filter:
        qs = qs.filter(role=role_filter)

    enr_by_stu = {}
    for enr in Enrollment.objects.select_related("section", "section__faculty"):
        enr_by_stu.setdefault(enr.student_id, []).append({
            "section_id": str(enr.section.id),
            "course_code": enr.section.course_code,
            "section_number": enr.section.section_number,
            "faculty_name": enr.section.faculty.full_name,
            "faculty_id": enr.section.faculty.institutional_id,
            "faculty_email": enr.section.faculty.official_email,
        })

    taught_by_fac = {}
    for sec in CourseSection.objects.all():
        taught_by_fac.setdefault(sec.faculty_id, []).append({
            "id": str(sec.id),
            "course_code": sec.course_code,
            "section_number": sec.section_number,
            "enrolled_count": Enrollment.objects.filter(section=sec).count(),
        })

    items = []
    for u in qs:
        row = serialize_user(u)
        row["enrolled_courses"] = enr_by_stu.get(u.id, [])
        row["taught_courses"] = taught_by_fac.get(u.id, [])
        items.append(row)
    return Response({"users": items})


@api_view(["POST"])
@require_auth(["ADMIN"])
def enroll_student(request):
    student_id = request.data.get("student_id")
    section_id = request.data.get("section_id")
    try:
        stu = CampusUser.objects.get(id=student_id, role="STUDENT")
        sec = CourseSection.objects.get(id=section_id)
    except Exception:
        return Response({"error": "Invalid student or course section."}, status=404)
    _, created = enroll_student_with_grade(stu, sec)
    sync_student_tuition_invoice(stu, semester="Current Term", created_by=request.campus_user)
    log_audit(request.campus_user, "ENROLL_STUDENT", "Enrollment", f"{stu.institutional_id} -> {sec.course_code}")
    return Response({"enrolled": True, "created": created})


# ============================================================
# 2. DASHBOARD KPIs & LIVE ANALYTICS
# ============================================================
@api_view(["GET"])
@require_auth()
def dashboard_overview(request):
    user = request.campus_user
    total_students = CampusUser.objects.filter(role="STUDENT").count()
    total_faculty = CampusUser.objects.filter(role="FACULTY").count()
    total_staff_officers = CampusUser.objects.filter(
        role__in=["ADMIN", "EXAM_OFFICE", "FINANCE_OFFICER", "FACILITY_STAFF"]
    ).count()
    total_rooms = Classroom.objects.count()
    total_sections = CourseSection.objects.count()
    total_departments = Department.objects.count()
    total_bookings = RoomBooking.objects.filter(approval_status="CONFIRMED").count()
    open_tickets = MaintenanceTicket.objects.exclude(status="RESOLVED").count()
    escalated_tickets = MaintenanceTicket.objects.filter(status="ESCALATED").count()
    active_sessions = AttendanceSession.objects.filter(is_locked=False).count()
    total_books_avail = sum(r.available_copies for r in LibraryResource.objects.all())
    pending_services = CampusServiceRequest.objects.filter(status__in=["PENDING", "UNDER_REVIEW"]).count()
    pending_expenses = BudgetExpense.objects.filter(status="PENDING").count()

    att_total = AttendanceRecord.objects.count()
    att_present = AttendanceRecord.objects.filter(status__in=["PRESENT", "LATE"]).count()
    overall_att_pct = round((att_present / att_total * 100), 1) if att_total else 100.0

    # Real institutional metrics (zero hardcoded percentages)
    total_tickets = MaintenanceTicket.objects.count()
    resolved_tickets = MaintenanceTicket.objects.filter(status="RESOLVED").count()
    sla_compliance_pct = round((resolved_tickets / total_tickets * 100), 1) if total_tickets else 100.0

    total_grades = GradeRecord.objects.count()
    endorsed_grades = GradeRecord.objects.filter(lock_status="CHAIR_ENDORSED").count()
    locked_grades = GradeRecord.objects.filter(lock_status="CONTROLLER_LOCKED").count()
    grade_lock_pct = round((locked_grades / total_grades * 100), 1) if total_grades else 0.0

    invoices_all = FeeInvoice.objects.all()
    gross_billed = sum(float(i.gross_amount - i.waiver_amount) for i in invoices_all)
    collected_total = sum(float(i.paid_amount) for i in invoices_all)
    fee_collection_pct = round((collected_total / gross_billed * 100), 1) if gross_billed > 0 else 100.0

    student_courses = []
    student_finance = None
    student_grades = []
    gpa_summary = None
    recent_materials = []
    faculty_sections = []
    role_queues = {}
    admin_feed = []

    def _mat_dict(m: CourseMaterial):
        sub = AssignmentSubmission.objects.filter(material=m, student=user).first() if user.role == "STUDENT" else None
        return {
            "id": str(m.id),
            "section_id": str(m.section.id),
            "course_code": m.section.course_code,
            "course_title": m.section.course_title,
            "section_number": m.section.section_number,
            "title": m.title,
            "material_type": m.material_type,
            "description": m.description,
            "uploaded_by": m.uploaded_by.full_name,
            "attachment_url": m.attachment_url,
            "attachment_name": m.attachment_name,
            "external_link": m.external_link,
            "due_date": str(m.due_date) if m.due_date else None,
            "created_at": m.created_at.isoformat(),
            "submission_status": sub.status if sub else None,
        }

    if user.role == "STUDENT":
        student_finance = get_student_financial_summary(user)
        gpa_summary = get_student_gpa_summary(user)
        enrolled_section_ids = []
        for enr in Enrollment.objects.filter(student=user).select_related("section", "section__faculty", "section__classroom"):
            sec = enr.section
            enrolled_section_ids.append(sec.id)
            total_cls = AttendanceSession.objects.filter(section=sec).count()
            present_cls = AttendanceRecord.objects.filter(
                session__section=sec, student=user, status__in=["PRESENT", "LATE"]
            ).count()
            pct = round((present_cls / total_cls * 100), 1) if total_cls else 100.0
            student_courses.append({
                "section_id": str(sec.id),
                "course_code": sec.course_code,
                "course_title": sec.course_title,
                "section_number": sec.section_number,
                "faculty_name": sec.faculty.full_name,
                "room": sec.classroom.room_number if sec.classroom else "TBA",
                "building": sec.classroom.building if sec.classroom else "",
                "schedule_slot": sec.schedule_slot,
                "attended": present_cls,
                "total_classes": total_cls,
                "attendance_pct": pct,
                "warning": pct < 75.0 and total_cls > 0,
            })

        recent_materials = [
            _mat_dict(m)
            for m in CourseMaterial.objects.filter(section_id__in=enrolled_section_ids).select_related("section", "uploaded_by")[:8]
        ]
        student_grades = [
            {
                "id": str(g.id),
                "course_code": g.section.course_code,
                "course_title": g.section.course_title,
                "faculty_name": g.section.faculty.full_name,
                "continuous_score": float(g.continuous_score),
                "final_exam_score": float(g.final_exam_score),
                "total_score": float(g.total_score),
                "letter_grade": g.letter_grade,
                "grade_points": float(g.grade_points),
                "lock_status": g.lock_status,
            }
            for g in GradeRecord.objects.filter(student=user).select_related("section", "section__faculty")
        ]
    elif user.role == "FACULTY":
        taught_qs = CourseSection.objects.filter(faculty=user).select_related("classroom")
        for sec in taught_qs:
            sec_enrolls = Enrollment.objects.filter(section=sec).select_related("student")
            faculty_sections.append({
                "id": str(sec.id),
                "course_code": sec.course_code,
                "course_title": sec.course_title,
                "section_number": sec.section_number,
                "room": sec.classroom.room_number if sec.classroom else "TBA",
                "building": sec.classroom.building if sec.classroom else "",
                "schedule_slot": sec.schedule_slot,
                "enrolled_count": sec_enrolls.count(),
                "enrolled_students": [
                    {
                        "id": str(e.student.id),
                        "institutional_id": e.student.institutional_id,
                        "full_name": e.student.full_name,
                        "official_email": e.student.official_email,
                    }
                    for e in sec_enrolls
                ],
                "materials_count": CourseMaterial.objects.filter(section=sec).count(),
                "pending_grades": GradeRecord.objects.filter(section=sec, lock_status="DRAFT", total_score=0).count(),
            })
        recent_materials = [
            _mat_dict(m)
            for m in CourseMaterial.objects.filter(section__faculty=user).select_related("section", "uploaded_by")[:6]
        ]
    else:
        recent_materials = [
            _mat_dict(m)
            for m in CourseMaterial.objects.select_related("section", "uploaded_by").all()[:6]
        ]

    if user.role in ("ADMIN", "EXAM_OFFICE", "FINANCE_OFFICER", "FACILITY_STAFF"):
        role_queues = {
            "endorsed_grades_ready": endorsed_grades,
            "draft_grades": GradeRecord.objects.filter(lock_status="DRAFT").count(),
            "locked_grades": locked_grades,
            "upcoming_exams": ExamSchedule.objects.count(),
            "pending_services": pending_services,
            "pending_expenses": pending_expenses,
            "unpaid_invoices": FeeInvoice.objects.exclude(status__in=["PAID", "WAIVED"]).count(),
            "open_tickets": open_tickets,
            "pending_confirmation_tickets": MaintenanceTicket.objects.filter(status="PENDING_CONFIRMATION").count(),
            "active_library_loans": LibraryLoan.objects.filter(status="BORROWED").count(),
        }

    if user.role == "ADMIN":
        admin_feed = [
            {
                "id": str(a.id),
                "actor_email": a.actor_email,
                "action": a.action,
                "target_entity": a.target_entity,
                "details": a.details,
                "created_at": a.created_at.isoformat(),
            }
            for a in AuditLog.objects.all()[:10]
        ]

    my_pending_confirmations = MaintenanceTicket.objects.filter(
        reporter=user, status="PENDING_CONFIRMATION"
    ).count()

    visible_notices = _visible_notices_for_user(user)
    emergency_notices = visible_notices.filter(is_emergency=True)[:3]
    recent_notices = visible_notices[:10]

    return Response({
        "kpis": {
            "total_students": total_students,
            "total_faculty": total_faculty,
            "total_staff_officers": total_staff_officers,
            "total_departments": total_departments,
            "total_sections": total_sections,
            "total_rooms": total_rooms,
            "confirmed_bookings": total_bookings,
            "open_tickets": open_tickets,
            "escalated_tickets": escalated_tickets,
            "active_attendance_sessions": active_sessions,
            "overall_attendance_pct": overall_att_pct,
            "library_available_units": total_books_avail,
            "pending_services": pending_services,
            "pending_expenses": pending_expenses,
            "sla_compliance_pct": sla_compliance_pct,
            "grade_lock_pct": grade_lock_pct,
            "fee_collection_pct": fee_collection_pct,
            "total_collected": collected_total,
            "total_receivable": max(0.0, round(gross_billed - collected_total, 2)),
            "my_pending_confirmations": my_pending_confirmations,
            "total_materials": CourseMaterial.objects.count(),
        },
        "student_courses": student_courses,
        "student_finance": student_finance,
        "student_grades": student_grades,
        "gpa_summary": gpa_summary,
        "recent_materials": recent_materials,
        "faculty_sections": faculty_sections,
        "role_queues": role_queues,
        "admin_feed": admin_feed,
        "emergency_alerts": [
            {
                "id": str(n.id),
                "title": n.title,
                "content": n.content,
                "created_at": n.created_at.isoformat(),
            }
            for n in emergency_notices
        ],
        "recent_notices": [_serialize_notice(n) for n in recent_notices],
    })


# ============================================================
# 3. COURSES & SMART ATTENDANCE ENGINE
# ============================================================
@api_view(["GET"])
@require_auth()
def list_sections(request):
    user = request.campus_user
    include_all = request.GET.get("all") == "1"
    if include_all and user.role != "STUDENT":
        qs = CourseSection.objects.all()
    elif user.role == "FACULTY":
        qs = CourseSection.objects.filter(faculty=user)
    elif user.role == "STUDENT":
        sec_ids = Enrollment.objects.filter(student=user).values_list("section_id", flat=True)
        qs = CourseSection.objects.filter(id__in=sec_ids)
    else:
        qs = CourseSection.objects.all()

    data = []
    for sec in qs.select_related("faculty", "classroom"):
        sec_enrolls = Enrollment.objects.filter(section=sec).select_related("student")
        data.append({
            "id": str(sec.id),
            "course_code": sec.course_code,
            "course_title": sec.course_title,
            "department": sec.department,
            "credits": float(sec.credits),
            "section_number": sec.section_number,
            "semester": sec.semester,
            "schedule_slot": sec.schedule_slot,
            "faculty_id": str(sec.faculty.id),
            "faculty_name": sec.faculty.full_name,
            "faculty_code": sec.faculty.institutional_id,
            "faculty_email": sec.faculty.official_email,
            "taught_by_me": sec.faculty_id == user.id,
            "classroom_id": str(sec.classroom.id) if sec.classroom else None,
            "room": sec.classroom.room_number if sec.classroom else "TBA",
            "building": sec.classroom.building if sec.classroom else "",
            "enrolled_count": sec_enrolls.count(),
            "enrolled_students": [
                {
                    "id": str(e.student.id),
                    "institutional_id": e.student.institutional_id,
                    "full_name": e.student.full_name,
                    "official_email": e.student.official_email,
                }
                for e in sec_enrolls
            ] if user.role != "STUDENT" else [],
            "capacity": sec.capacity,
        })
    return Response({"sections": data})


@api_view(["GET"])
@require_auth()
def list_attendance_sessions(request):
    user = request.campus_user
    if user.role == "FACULTY":
        qs = AttendanceSession.objects.filter(faculty=user)
    elif user.role == "STUDENT":
        sec_ids = Enrollment.objects.filter(student=user).values_list("section_id", flat=True)
        qs = AttendanceSession.objects.filter(section_id__in=sec_ids)
    else:
        qs = AttendanceSession.objects.all()

    sessions = []
    for s in qs.select_related("section", "faculty"):
        recs = list(s.records.select_related("student"))
        my_status = None
        if user.role == "STUDENT":
            mine = next((r for r in recs if r.student_id == user.id), None)
            my_status = mine.status if mine else ("NOT_MARKED" if not s.is_locked else "ABSENT")
        sessions.append({
            "id": str(s.id),
            "section_id": str(s.section.id),
            "course_code": s.section.course_code,
            "course_title": s.section.course_title,
            "section_number": s.section.section_number,
            "faculty_name": s.faculty.full_name,
            "rotating_token": s.rotating_token if user.role != "STUDENT" or s.is_locked else "HIDDEN",
            "session_date": str(s.session_date),
            "started_at": s.started_at.isoformat(),
            "expiration_minutes": s.expiration_minutes,
            "is_locked": s.is_locked,
            "present_count": sum(1 for r in recs if r.status in ("PRESENT", "LATE")),
            "flagged_count": sum(1 for r in recs if r.status == "FLAGGED"),
            "absent_count": sum(1 for r in recs if r.status == "ABSENT"),
            "my_status": my_status,
            "records": [
                {
                    "id": str(r.id),
                    "student_id": r.student.institutional_id,
                    "student_name": r.student.full_name,
                    "status": r.status,
                    "device_fingerprint": r.device_fingerprint,
                    "is_manual_override": r.is_manual_override,
                    "override_reason": r.override_reason,
                    "marked_at": r.marked_at.isoformat(),
                }
                for r in recs
            ] if user.role in ("FACULTY", "ADMIN") else [],
        })
    return Response({"sessions": sessions})


@api_view(["POST"])
@require_auth(["FACULTY", "ADMIN"])
def start_attendance_session(request):
    section_id = request.data.get("section_id")
    exp_mins = int(request.data.get("expiration_minutes") or 15)
    try:
        sec = CourseSection.objects.get(id=section_id)
    except CourseSection.DoesNotExist:
        return Response({"error": "Course section not found."}, status=404)

    token = "".join(random.choices(string.ascii_uppercase + string.digits, k=6))
    session = AttendanceSession.objects.create(
        section=sec,
        faculty=request.campus_user,
        rotating_token=token,
        expiration_minutes=exp_mins,
        is_qr_enabled=True,
    )
    log_audit(request.campus_user, "START_ATTENDANCE_SESSION", "AttendanceSession", f"Opened {sec.course_code} token={token}")
    return Response({"id": str(session.id), "rotating_token": token}, status=201)


@api_view(["POST"])
@require_auth(["STUDENT"])
def student_checkin(request):
    token = (request.data.get("token") or "").strip().upper()
    device_fp = (request.data.get("device_fingerprint") or "browser-default").strip()[:80]
    client_ip = request.META.get("REMOTE_ADDR", "127.0.0.1")

    if not token:
        return Response({"error": "Attendance session token is required."}, status=400)

    session = AttendanceSession.objects.filter(rotating_token=token, is_locked=False).first()
    if not session:
        return Response({"error": "Invalid or expired/locked session token."}, status=400)

    student = request.campus_user
    if not Enrollment.objects.filter(student=student, section=session.section).exists():
        return Response({"error": "You are not enrolled in this course section."}, status=403)

    if AttendanceRecord.objects.filter(session=session, student=student).exists():
        return Response({"message": "Attendance already recorded for this session.", "status": "PRESENT"})

    # Concurrency / Proxy Device Fingerprint Check (from Assignment 2 & 3 spec)
    dup_device = AttendanceRecord.objects.filter(session=session, device_fingerprint=device_fp).exclude(student=student).exists()
    status_val = "FLAGGED" if dup_device else "PRESENT"

    AttendanceRecord.objects.create(
        session=session,
        student=student,
        status=status_val,
        device_fingerprint=device_fp,
        client_ip=client_ip,
    )
    if dup_device:
        log_audit(student, "PROXY_FLAGGED_CHECKIN", "AttendanceRecord", f"Duplicate device {device_fp} in {session.section.course_code}")
        return Response({"warning": "Check-in flagged for instructor proxy review (duplicate device detected).", "status": "FLAGGED"}, status=202)

    return Response({"message": "Check-in verified and saved!", "status": "PRESENT"}, status=201)


@api_view(["POST"])
@require_auth(["FACULTY", "ADMIN"])
def lock_attendance_session(request, session_id):
    try:
        session = AttendanceSession.objects.get(id=session_id)
    except AttendanceSession.DoesNotExist:
        return Response({"error": "Session not found."}, status=404)

    with transaction.atomic():
        enrolled = Enrollment.objects.filter(section=session.section).select_related("student")
        existing_stu_ids = set(AttendanceRecord.objects.filter(session=session).values_list("student_id", flat=True))
        for enr in enrolled:
            if enr.student_id not in existing_stu_ids:
                AttendanceRecord.objects.create(session=session, student=enr.student, status="ABSENT")
        session.is_locked = True
        session.locked_at = timezone.now()
        session.save()
        log_audit(request.campus_user, "LOCK_ATTENDANCE_SESSION", "AttendanceSession", f"Locked {session.section.course_code}")
    return Response({"locked": True})


@api_view(["POST"])
@require_auth(["FACULTY", "ADMIN"])
def override_attendance_record(request, record_id):
    new_status = request.data.get("status", "PRESENT")
    reason = (request.data.get("reason") or "Instructor 24-hour verification discretion").strip()
    try:
        rec = AttendanceRecord.objects.get(id=record_id)
    except AttendanceRecord.DoesNotExist:
        return Response({"error": "Attendance record not found."}, status=404)
    rec.status = new_status
    rec.is_manual_override = True
    rec.override_reason = reason
    rec.save()
    log_audit(request.campus_user, "OVERRIDE_ATTENDANCE", "AttendanceRecord", f"{rec.student.institutional_id} -> {new_status}: {reason}")
    return Response({"updated": True, "status": rec.status})


# ============================================================
# 4. CLASSROOMS & CONFLICT-FREE ROOM BOOKING ENGINE
# ============================================================
@api_view(["GET"])
@require_auth()
def list_classrooms(request):
    rooms = []
    for r in Classroom.objects.all():
        rooms.append({
            "id": str(r.id),
            "room_number": r.room_number,
            "building": r.building,
            "floor": r.floor,
            "seat_capacity": r.seat_capacity,
            "is_lab_facility": r.is_lab_facility,
            "has_projector": r.has_projector,
            "has_ac": r.has_ac,
            "qr_code_tag": r.qr_code_tag,
        })
    return Response({"classrooms": rooms})


@api_view(["GET"])
@require_auth()
def list_bookings(request):
    qs = RoomBooking.objects.select_related("classroom", "requester").all()
    return Response({
        "bookings": [
            {
                "id": str(b.id),
                "classroom_id": str(b.classroom.id),
                "room_number": b.classroom.room_number,
                "building": b.classroom.building,
                "requester_name": b.requester.full_name,
                "booking_date": str(b.booking_date),
                "start_time": str(b.start_time)[:5],
                "end_time": str(b.end_time)[:5],
                "expected_attendees": b.expected_attendees,
                "purpose": b.purpose,
                "approval_status": b.approval_status,
                "gate_pass_code": b.gate_pass_code,
            }
            for b in qs
        ]
    })


@api_view(["POST"])
@require_auth()
def create_booking(request):
    classroom_id = request.data.get("classroom_id")
    booking_date = request.data.get("booking_date")
    start_time_str = request.data.get("start_time")
    end_time_str = request.data.get("end_time")
    attendees = int(request.data.get("expected_attendees") or 30)
    purpose = (request.data.get("purpose") or "").strip()

    if not classroom_id or not booking_date or not start_time_str or not end_time_str or not purpose:
        return Response({"error": "Classroom, date, start time, end time, and purpose are required."}, status=400)

    try:
        room = Classroom.objects.get(id=classroom_id)
        b_date = datetime.date.fromisoformat(booking_date)
        s_time = datetime.time.fromisoformat(start_time_str)
        e_time = datetime.time.fromisoformat(end_time_str)
    except Exception as exc:
        return Response({"error": f"Invalid booking inputs: {exc}"}, status=400)

    if s_time >= e_time:
        return Response({"error": "End time must be after start time."}, status=400)

    if attendees > room.seat_capacity:
        return Response({
            "error": f"Capacity exceeded: {room.room_number} holds {room.seat_capacity} seats, requested {attendees}."
        }, status=409)

    # Conflict Detection Engine (overlapping interval check)
    conflict = RoomBooking.objects.filter(
        classroom=room,
        booking_date=b_date,
        approval_status="CONFIRMED",
        start_time__lt=e_time,
        end_time__gt=s_time,
    ).first()

    if conflict:
        # Suggest nearest free alternative room meeting attendee capacity
        busy_ids = RoomBooking.objects.filter(
            booking_date=b_date,
            approval_status="CONFIRMED",
            start_time__lt=e_time,
            end_time__gt=s_time,
        ).values_list("classroom_id", flat=True)
        alt_rooms = Classroom.objects.filter(seat_capacity__gte=attendees).exclude(id__in=busy_ids).order_by("seat_capacity")[:3]
        return Response({
            "error": f"Conflict detected! {room.room_number} is already booked ({str(conflict.start_time)[:5]}-{str(conflict.end_time)[:5]} for '{conflict.purpose}').",
            "alternatives": [
                {"id": str(r.id), "room_number": r.room_number, "building": r.building, "seat_capacity": r.seat_capacity}
                for r in alt_rooms
            ],
        }, status=409)

    pass_code = f"PASS-{uuid.uuid4().hex[:6].upper()}"
    booking = RoomBooking.objects.create(
        classroom=room,
        requester=request.campus_user,
        booking_date=b_date,
        start_time=s_time,
        end_time=e_time,
        expected_attendees=attendees,
        purpose=purpose,
        approval_status="CONFIRMED",
        gate_pass_code=pass_code,
    )
    log_audit(request.campus_user, "CREATE_ROOM_BOOKING", "RoomBooking", f"{room.room_number} on {b_date} ({pass_code})")
    return Response({"id": str(booking.id), "gate_pass_code": pass_code, "approval_status": "CONFIRMED"}, status=201)


@api_view(["DELETE"])
@require_auth()
def cancel_booking(request, booking_id):
    try:
        b = RoomBooking.objects.get(id=booking_id)
    except RoomBooking.DoesNotExist:
        return Response({"error": "Booking not found."}, status=404)
    if request.campus_user.role not in ("ADMIN", "FACILITY_STAFF") and b.requester_id != request.campus_user.id:
        return Response({"error": "Not authorized to cancel this booking."}, status=403)
    code = b.gate_pass_code
    b.delete()
    log_audit(request.campus_user, "DELETE_ROOM_BOOKING", "RoomBooking", f"Cancelled booking {code}")
    return Response({"deleted": True})


# ============================================================
# 5. EXAMS & TWO-TIER GRADE LOCKING WORKFLOW
# ============================================================
@api_view(["GET", "POST"])
@require_auth()
def exams_view(request):
    user = request.campus_user
    if request.method == "GET":
        qs = ExamSchedule.objects.select_related("section", "classroom").all()
        admit_clearance = None
        clearance_matrix = []
        if user.role == "STUDENT":
            admit_clearance = compute_admit_clearance_for_student(user)
        elif user.role in ("EXAM_OFFICE", "ADMIN"):
            for stu in CampusUser.objects.filter(role="STUDENT", is_active=True):
                res = compute_admit_clearance_for_student(stu)
                clearance_matrix.extend(res["courses"])

        return Response({
            "exams": [
                {
                    "id": str(e.id),
                    "course_code": e.section.course_code,
                    "course_title": e.section.course_title,
                    "section_number": e.section.section_number,
                    "room": e.classroom.room_number if e.classroom else "Hall",
                    "exam_type": e.exam_type,
                    "exam_date": str(e.exam_date),
                    "time_slot": e.time_slot,
                }
                for e in qs
            ],
            "admit_clearance": admit_clearance,
            "clearance_matrix": clearance_matrix,
        })

    if request.campus_user.role not in ("EXAM_OFFICE", "ADMIN"):
        return Response({"error": "Only Examination Office or Admin can publish exam schedules."}, status=403)

    section_id = request.data.get("section_id")
    classroom_id = request.data.get("classroom_id")
    exam_type = request.data.get("exam_type", "MIDTERM")
    exam_date = request.data.get("exam_date")
    time_slot = request.data.get("time_slot", "10:00 AM - 12:00 PM")

    try:
        sec = CourseSection.objects.get(id=section_id)
        room = Classroom.objects.get(id=classroom_id) if classroom_id else sec.classroom
        dt = datetime.date.fromisoformat(exam_date)
    except Exception as exc:
        return Response({"error": f"Invalid exam schedule payload: {exc}"}, status=400)

    ex = ExamSchedule.objects.create(
        section=sec, classroom=room, exam_type=exam_type, exam_date=dt, time_slot=time_slot, published_by=request.campus_user
    )
    log_audit(request.campus_user, "PUBLISH_EXAM_SCHEDULE", "ExamSchedule", f"{sec.course_code} {exam_type} on {dt}")
    return Response({"id": str(ex.id)}, status=201)


@api_view(["GET", "POST"])
@require_auth()
def grades_view(request):
    user = request.campus_user
    if request.method == "GET":
        qs = GradeRecord.objects.select_related("section", "section__faculty", "student").all()
        gpa_summary = None
        if user.role == "STUDENT":
            # Students immediately see Faculty-submitted marks (provisional) as well as Controller-locked grades
            qs = qs.filter(student=user)
            gpa_summary = get_student_gpa_summary(user)
        elif user.role == "FACULTY":
            qs = qs.filter(section__faculty=user)

        return Response({
            "grades": [
                {
                    "id": str(g.id),
                    "section_id": str(g.section.id),
                    "course_code": g.section.course_code,
                    "course_title": g.section.course_title,
                    "credits": float(g.section.credits),
                    "faculty_name": g.section.faculty.full_name,
                    "student_id": g.student.institutional_id,
                    "student_name": g.student.full_name,
                    "continuous_score": float(g.continuous_score),
                    "final_exam_score": float(g.final_exam_score),
                    "total_score": float(g.total_score),
                    "letter_grade": g.letter_grade,
                    "grade_points": float(g.grade_points),
                    "lock_status": g.lock_status,
                    "is_official": g.lock_status == "CONTROLLER_LOCKED",
                }
                for g in qs
            ],
            "gpa_summary": gpa_summary,
        })

    if user.role not in ("FACULTY", "ADMIN"):
        return Response({"error": "Only course faculty or administration can enter marks."}, status=403)

    grade_id = request.data.get("grade_id")
    cont = float(request.data.get("continuous_score") or 0)
    final = float(request.data.get("final_exam_score") or 0)

    if cont < 0 or cont > 60 or final < 0 or final > 40:
        return Response({"error": "Continuous score must be 0-60 and Final exam score must be 0-40."}, status=400)

    try:
        g = GradeRecord.objects.select_related("section").get(id=grade_id)
    except GradeRecord.DoesNotExist:
        return Response({"error": "Grade record not found."}, status=404)

    if user.role == "FACULTY" and g.section.faculty_id != user.id:
        return Response({"error": "You can only submit marks for sections you teach."}, status=403)

    if g.lock_status == "CONTROLLER_LOCKED":
        return Response({"error": "Immutable Lock Active: Grades are locked by the Exam Controller and cannot be edited."}, status=403)

    total = round(cont + final, 2)
    letter, pts = compute_letter_grade(total)
    g.continuous_score = Decimal(str(cont))
    g.final_exam_score = Decimal(str(final))
    g.total_score = Decimal(str(total))
    g.letter_grade = letter
    g.grade_points = Decimal(str(pts))
    g.lock_status = "CHAIR_ENDORSED" if request.data.get("submit_for_lock") else "DRAFT"
    g.save()

    log_audit(user, "UPDATE_GRADE_MARKS", "GradeRecord", f"{g.section.course_code} {g.student.institutional_id} = {total} ({letter})")
    return Response({"updated": True, "total_score": total, "letter_grade": letter, "lock_status": g.lock_status})


@api_view(["POST"])
@require_auth(["EXAM_OFFICE", "ADMIN"])
def lock_section_grades(request):
    section_id = request.data.get("section_id")
    with transaction.atomic():
        qs = GradeRecord.objects.filter(section_id=section_id).select_related("student")
        if not qs.exists():
            return Response({"error": "No grade records found for section."}, status=404)
        students = list({g.student for g in qs})
        count = qs.update(lock_status="CONTROLLER_LOCKED", locked_by=request.campus_user, locked_at=timezone.now())
        for stu in students:
            recompute_student_cgpa(stu)
        log_audit(request.campus_user, "TWO_TIER_GRADE_LOCK", "GradeRecord", f"Controller locked section {section_id} ({count} rows)")
    return Response({"locked": True, "count": count})


# ============================================================
# 6. MAINTENANCE TICKETING & LIBRARY RESOURCES
# ============================================================
@api_view(["GET", "POST"])
@require_auth()
def tickets_view(request):
    user = request.campus_user
    if request.method == "GET":
        qs = MaintenanceTicket.objects.select_related("reporter", "classroom", "assigned_staff").all()
        return Response({
            "tickets": [
                {
                    "id": str(t.id),
                    "ticket_code": t.ticket_code,
                    "reporter_id": str(t.reporter.id),
                    "reporter_name": t.reporter.full_name,
                    "location_label": t.location_label,
                    "category": t.category,
                    "description": t.description,
                    "assigned_to": t.assigned_staff.full_name if t.assigned_staff else "Queue",
                    "status": t.status,
                    "photo_proof_url": t.photo_proof_url,
                    "sla_deadline": t.sla_deadline.isoformat(),
                    "created_at": t.created_at.isoformat(),
                }
                for t in qs
            ]
        })

    location = (request.data.get("location_label") or "").strip()
    classroom_id = request.data.get("classroom_id")
    category = request.data.get("category", "AUDIO_VISUAL")
    description = (request.data.get("description") or "").strip()

    if not description:
        return Response({"error": "Defect description is required."}, status=400)

    room = Classroom.objects.filter(id=classroom_id).first() if classroom_id else None
    if room and not location:
        location = f"{room.building} - {room.room_number}"
    if not location:
        location = "General Academic Block"

    staff = CampusUser.objects.filter(role="FACILITY_STAFF").first()
    code = f"TKT-{random.randint(1000, 9999)}"
    ticket = MaintenanceTicket.objects.create(
        ticket_code=code,
        reporter=user,
        classroom=room,
        location_label=location,
        category=category,
        description=description,
        assigned_staff=staff,
        status="IN_PROGRESS" if staff else "OPEN",
        sla_deadline=timezone.now() + datetime.timedelta(hours=4),
    )
    log_audit(user, "CREATE_MAINTENANCE_TICKET", "MaintenanceTicket", f"{code} at {location} ({category})")
    return Response({"id": str(ticket.id), "ticket_code": code}, status=201)


@api_view(["POST"])
@require_auth(["FACILITY_STAFF", "ADMIN"])
def submit_ticket_proof(request, ticket_id):
    try:
        t = MaintenanceTicket.objects.get(id=ticket_id)
    except MaintenanceTicket.DoesNotExist:
        return Response({"error": "Ticket not found."}, status=404)

    proof_url = (request.data.get("photo_proof_url") or "").strip()
    if "photo" in request.FILES:
        f = request.FILES["photo"]
        upload_dir = os.path.join(settings.MEDIA_ROOT, "ticket_proofs")
        os.makedirs(upload_dir, exist_ok=True)
        fname = f"{t.ticket_code}_{uuid.uuid4().hex[:6]}_{f.name}"
        fpath = os.path.join(upload_dir, fname)
        with open(fpath, "wb+") as dest:
            for chunk in f.chunks():
                dest.write(chunk)
        proof_url = f"/media/ticket_proofs/{fname}"

    if not proof_url:
        proof_url = f"verified://repair-photo-{t.ticket_code}.jpg (Timestamp: {timezone.now().strftime('%Y-%m-%d %H:%M')})"

    t.photo_proof_url = proof_url
    t.status = "PENDING_CONFIRMATION"
    t.save()
    log_audit(request.campus_user, "UPLOAD_REPAIR_PROOF", "MaintenanceTicket", f"{t.ticket_code} pending complainant verification")
    return Response({"status": t.status, "photo_proof_url": proof_url})


@api_view(["POST"])
@require_auth()
def confirm_ticket_closure(request, ticket_id):
    try:
        t = MaintenanceTicket.objects.get(id=ticket_id)
    except MaintenanceTicket.DoesNotExist:
        return Response({"error": "Ticket not found."}, status=404)

    action = request.data.get("decision", "CONFIRM")
    if action == "DISPUTE":
        t.status = "ESCALATED"
        t.save()
        log_audit(request.campus_user, "DISPUTE_MAINTENANCE_CLOSURE", "MaintenanceTicket", f"{t.ticket_code} disputed & escalated")
        return Response({"status": t.status})

    t.status = "RESOLVED"
    t.closed_at = timezone.now()
    t.save()
    log_audit(request.campus_user, "CONFIRM_MAINTENANCE_CLOSURE", "MaintenanceTicket", f"{t.ticket_code} verified closed")
    return Response({"status": t.status})


@api_view(["GET", "POST"])
@require_auth()
def library_view(request):
    user = request.campus_user
    if request.method == "GET":
        resources = [
            {
                "id": str(r.id),
                "asset_code": r.asset_code,
                "title": r.title,
                "author_or_brand": r.author_or_brand,
                "category": r.category,
                "total_copies": r.total_copies,
                "available_copies": r.available_copies,
                "shelf_location": r.shelf_location,
            }
            for r in LibraryResource.objects.all()
        ]
        loans_qs = LibraryLoan.objects.select_related("resource", "borrower").all()
        if user.role == "STUDENT":
            loans_qs = loans_qs.filter(borrower=user)
        loans = [
            {
                "id": str(l.id),
                "asset_code": l.resource.asset_code,
                "title": l.resource.title,
                "borrower_id": l.borrower.institutional_id,
                "borrower_name": l.borrower.full_name,
                "due_date": str(l.due_date),
                "status": l.status,
            }
            for l in loans_qs
        ]
        return Response({"resources": resources, "loans": loans})

    # Borrow / Return / Add Resource
    action = request.data.get("action", "BORROW")
    if action == "ADD" and user.role in ("FACILITY_STAFF", "ADMIN"):
        r = LibraryResource.objects.create(
            asset_code=request.data.get("asset_code"),
            title=request.data.get("title"),
            author_or_brand=request.data.get("author_or_brand", "Academic Press"),
            category=request.data.get("category", "BOOK"),
            total_copies=int(request.data.get("total_copies") or 5),
            available_copies=int(request.data.get("total_copies") or 5),
            shelf_location=request.data.get("shelf_location", "Main Library"),
        )
        log_audit(user, "ADD_LIBRARY_RESOURCE", "LibraryResource", f"Added {r.asset_code}")
        return Response({"id": str(r.id)}, status=201)

    if action == "RETURN":
        loan_id = request.data.get("loan_id")
        try:
            with transaction.atomic():
                loan = LibraryLoan.objects.select_related("resource").get(id=loan_id, status="BORROWED")
                loan.status = "RETURNED"
                loan.returned_at = timezone.now()
                loan.save()
                loan.resource.available_copies += 1
                loan.resource.save()
                log_audit(user, "RETURN_LIBRARY_RESOURCE", "LibraryLoan", f"Returned {loan.resource.asset_code}")
            return Response({"returned": True})
        except LibraryLoan.DoesNotExist:
            return Response({"error": "Active loan not found."}, status=404)

    resource_id = request.data.get("resource_id")
    try:
        with transaction.atomic():
            res = LibraryResource.objects.select_for_update().get(id=resource_id)
            if res.available_copies <= 0:
                return Response({"error": "No copies currently available."}, status=409)
            res.available_copies -= 1
            res.save()
            loan = LibraryLoan.objects.create(
                resource=res,
                borrower=user,
                due_date=timezone.localdate() + datetime.timedelta(days=14),
            )
            log_audit(user, "BORROW_LIBRARY_RESOURCE", "LibraryLoan", f"{user.institutional_id} borrowed {res.asset_code}")
        return Response({"id": str(loan.id), "status": "BORROWED"}, status=201)
    except LibraryResource.DoesNotExist:
        return Response({"error": "Library resource not found."}, status=404)


# ============================================================
# 7. CAMPUS NOTICES & AUDIT LOGS
# ============================================================
def _visible_notices_for_user(user: CampusUser):
    """Scope notices so enrolled Students see Campus + their Enrolled Course Notices/Tasks."""
    qs = CampusNotice.objects.select_related("author", "section").all()
    if user.role == "ADMIN":
        return qs
    if user.role == "STUDENT":
        enr_sec_ids = Enrollment.objects.filter(student=user).values_list("section_id", flat=True)
        return qs.filter(
            Q(section__isnull=True, target_audience__in=["ALL", "STUDENT"])
            | Q(section_id__in=enr_sec_ids)
        )
    if user.role == "FACULTY":
        return qs.filter(
            Q(section__isnull=True, target_audience__in=["ALL", "FACULTY"])
            | Q(author=user)
            | Q(section__faculty=user)
        ).distinct()
    return qs.filter(
        Q(section__isnull=True, target_audience__in=["ALL", "STAFF"])
        | Q(author=user)
    ).distinct()


def _serialize_notice(n: CampusNotice):
    return {
        "id": str(n.id),
        "section_id": str(n.section.id) if n.section else None,
        "course_code": n.section.course_code if n.section else None,
        "section_number": n.section.section_number if n.section else None,
        "title": n.title,
        "content": n.content,
        "target_audience": n.target_audience,
        "is_task": n.is_task,
        "due_date": str(n.due_date) if n.due_date else None,
        "is_emergency": n.is_emergency,
        "override_date": str(n.override_date) if n.override_date else None,
        "author_name": n.author.full_name,
        "created_at": n.created_at.isoformat(),
    }


@api_view(["GET", "POST"])
@require_auth()
def notices_view(request):
    user = request.campus_user
    if request.method == "GET":
        qs = _visible_notices_for_user(user)
        return Response({"notices": [_serialize_notice(n) for n in qs]})

    if user.role not in ("ADMIN", "FACULTY", "EXAM_OFFICE", "FINANCE_OFFICER"):
        return Response({"error": "Not authorized to broadcast campus or course notices."}, status=403)

    title = (request.data.get("title") or "").strip()
    content = (request.data.get("content") or "").strip()
    audience = request.data.get("target_audience", "ALL")
    section_id = request.data.get("section_id") or None
    is_task = bool(request.data.get("is_task", False))
    due_date_str = (request.data.get("due_date") or "").strip()
    is_emergency = bool(request.data.get("is_emergency", False))
    override_date_str = request.data.get("override_date")

    if not title or not content:
        return Response({"error": "Title and content are required."}, status=400)

    sec = None
    if section_id:
        sec = CourseSection.objects.filter(id=section_id).first()
        if not sec:
            return Response({"error": "Target course section not found."}, status=404)
        if user.role == "FACULTY" and sec.faculty_id != user.id:
            return Response({"error": "You can only post course notices to your own taught sections."}, status=403)
        audience = "STUDENT"

    due_dt = None
    if due_date_str:
        try:
            due_dt = datetime.date.fromisoformat(due_date_str)
        except ValueError:
            return Response({"error": "Invalid due date format (YYYY-MM-DD)."}, status=400)

    override_dt = None
    suspended_count = 0
    with transaction.atomic():
        if is_emergency and override_date_str:
            override_dt = datetime.date.fromisoformat(override_date_str)
            suspended_count = RoomBooking.objects.filter(
                booking_date=override_dt, approval_status="CONFIRMED"
            ).update(approval_status="OVERRIDE_SUSPENDED")

        notice = CampusNotice.objects.create(
            author=user,
            section=sec,
            title=title,
            content=content,
            target_audience=audience,
            is_task=is_task,
            due_date=due_dt,
            is_emergency=is_emergency,
            override_date=override_dt,
        )
        scope_label = f"course={sec.course_code}" if sec else f"audience={audience}"
        log_audit(
            user,
            "EMERGENCY_BROADCAST" if is_emergency else ("COURSE_TASK_NOTICE" if sec else "PUBLISH_NOTICE"),
            "CampusNotice",
            f"'{title}' ({scope_label}, task={is_task}, emergency={is_emergency}, suspended_bookings={suspended_count})",
        )
    return Response({"id": str(notice.id), "notice": _serialize_notice(notice), "suspended_bookings": suspended_count}, status=201)


@api_view(["GET"])
@require_auth(["ADMIN", "FACULTY", "EXAM_OFFICE", "FINANCE_OFFICER"])
def audit_logs_view(request):
    qs = AuditLog.objects.all()[:60]
    return Response({
        "logs": [
            {
                "id": str(a.id),
                "actor_email": a.actor_email,
                "action": a.action,
                "target_entity": a.target_entity,
                "details": a.details,
                "sha256_chain_hash": a.sha256_chain_hash[:18] + "...",
                "created_at": a.created_at.isoformat(),
            }
            for a in qs
        ]
    })
