from decimal import Decimal
from django.db import transaction
from django.db.models import Count, Q, Sum
from rest_framework.decorators import api_view
from rest_framework.response import Response

from .auth_utils import hash_password, log_audit, require_auth
from .helpers import (
    enroll_student_with_grade,
    issue_semester_tuition_invoice,
    provision_starter_section_for_faculty,
    recompute_student_cgpa,
    serialize_user,
)
from .models import (
    AttendanceSession,
    BudgetExpense,
    CampusServiceRequest,
    CampusUser,
    Classroom,
    CourseSection,
    Department,
    Enrollment,
    ExamSchedule,
    FeeInvoice,
    GradeRecord,
    MaintenanceTicket,
    PasswordResetRequest,
)


@api_view(["GET"])
@require_auth(["ADMIN"])
def admin_overview(request):
    """Aggregate university-wide governance telemetry for Central Administration."""
    role_counts = {
        row["role"]: row["total"]
        for row in CampusUser.objects.values("role").annotate(total=Count("id"))
    }
    grade_counts = {
        row["lock_status"]: row["total"]
        for row in GradeRecord.objects.values("lock_status").annotate(total=Count("id"))
    }
    inv_agg = FeeInvoice.objects.aggregate(
        billed=Sum("gross_amount"),
        waived=Sum("waiver_amount"),
        paid=Sum("paid_amount"),
    )
    total_billed = float(inv_agg["billed"] or 0)
    total_waived = float(inv_agg["waived"] or 0)
    total_collected = float(inv_agg["paid"] or 0)

    return Response({
        "governance": {
            "total_users": CampusUser.objects.count(),
            "active_users": CampusUser.objects.filter(is_active=True).count(),
            "inactive_users": CampusUser.objects.filter(is_active=False).count(),
            "role_counts": role_counts,
            "departments_count": Department.objects.count(),
            "classrooms_count": Classroom.objects.count(),
            "sections_count": CourseSection.objects.count(),
            "enrollments_count": Enrollment.objects.count(),
            "scheduled_exams_count": ExamSchedule.objects.count(),
            "active_attendance_windows": AttendanceSession.objects.filter(is_locked=False).count(),
            "grade_locks": {
                "draft": grade_counts.get("DRAFT", 0),
                "endorsed": grade_counts.get("CHAIR_ENDORSED", 0),
                "locked": grade_counts.get("CONTROLLER_LOCKED", 0),
            },
            "pending_service_requests": CampusServiceRequest.objects.filter(status__in=["PENDING", "UNDER_REVIEW"]).count(),
            "pending_expenses": BudgetExpense.objects.filter(status="PENDING").count(),
            "pending_password_resets": PasswordResetRequest.objects.filter(status="PENDING_ADMIN").count(),
            "open_maintenance": MaintenanceTicket.objects.exclude(status="RESOLVED").count(),
            "escalated_maintenance": MaintenanceTicket.objects.filter(status="ESCALATED").count(),
            "total_billed": total_billed,
            "total_collected": total_collected,
            "outstanding_receivables": max(0.0, round(total_billed - total_waived - total_collected, 2)),
        }
    })


@api_view(["GET", "POST"])
@require_auth(["ADMIN"])
def admin_users_manage(request):
    """List, search, or provision any institutional user account as Central Administration."""
    if request.method == "GET":
        qs = CampusUser.objects.all()
        role = request.GET.get("role")
        q = (request.GET.get("q") or "").strip()
        if role and role != "ALL":
            qs = qs.filter(role=role)
        if q:
            qs = qs.filter(
                Q(full_name__icontains=q)
                | Q(official_email__icontains=q)
                | Q(institutional_id__icontains=q)
                | Q(department__icontains=q)
            )
        return Response({"users": [serialize_user(u) for u in qs]})

    data = request.data
    full_name = (data.get("full_name") or "").strip()
    email = (data.get("official_email") or "").strip().lower()
    inst_id = (data.get("institutional_id") or "").strip()
    password = data.get("password") or "iub@2026"
    role = data.get("role") or "STUDENT"
    department = (data.get("department") or "CSE").strip()

    valid_roles = {r[0] for r in CampusUser.ROLE_CHOICES}
    if role not in valid_roles:
        return Response({"error": f"Invalid institutional role: {role}"}, status=400)
    if not full_name or not email or not inst_id:
        return Response({"error": "Full name, official email, and institutional ID are required."}, status=400)
    if CampusUser.objects.filter(Q(official_email=email) | Q(institutional_id=inst_id)).exists():
        return Response({"error": "Email or Institutional ID already exists."}, status=409)

    with transaction.atomic():
        user = CampusUser.objects.create(
            full_name=full_name,
            official_email=email,
            password_hash=hash_password(password),
            role=role,
            institutional_id=inst_id,
            department=department,
            program=(data.get("program") or "").strip(),
            phone=(data.get("phone") or "").strip(),
            designation=(data.get("designation") or "").strip() or role.replace("_", " ").title(),
            office_room=(data.get("office_room") or "").strip(),
        )
        if role == "STUDENT":
            for sec in CourseSection.objects.all()[:2]:
                enroll_student_with_grade(user, sec)
            issue_semester_tuition_invoice(user, semester="Current Term", created_by=request.campus_user)
        elif role == "FACULTY":
            provision_starter_section_for_faculty(user)

        log_audit(request.campus_user, "ADMIN_CREATE_USER", "CampusUser", f"Provisioned {inst_id} ({role})")

    return Response({"user": serialize_user(user)}, status=201)


@api_view(["PATCH", "DELETE"])
@require_auth(["ADMIN"])
def admin_user_detail(request, user_id):
    """Update role, department, status, or password — or remove non-self account."""
    try:
        target = CampusUser.objects.get(id=user_id)
    except CampusUser.DoesNotExist:
        return Response({"error": "User not found."}, status=404)

    if request.method == "DELETE":
        if target.id == request.campus_user.id:
            return Response({"error": "Cannot delete the currently signed-in Administrator."}, status=400)
        ref = f"{target.institutional_id} ({target.official_email})"
        target.delete()
        log_audit(request.campus_user, "ADMIN_DELETE_USER", "CampusUser", f"Removed account {ref}")
        return Response({"deleted": True})

    data = request.data
    if "is_active" in data:
        next_active = bool(data.get("is_active"))
        if target.id == request.campus_user.id and not next_active:
            return Response({"error": "Cannot suspend your own active Administrator session."}, status=400)
        target.is_active = next_active

    valid_roles = {r[0] for r in CampusUser.ROLE_CHOICES}
    if data.get("role"):
        if data["role"] not in valid_roles:
            return Response({"error": "Invalid role value."}, status=400)
        target.role = data["role"]

    for field in ("full_name", "department", "program", "phone", "designation", "office_room"):
        if field in data and data[field] is not None:
            setattr(target, field, str(data[field]).strip())

    if data.get("new_password"):
        target.password_hash = hash_password(str(data["new_password"]))

    target.save()
    log_audit(
        request.campus_user,
        "ADMIN_UPDATE_USER",
        "CampusUser",
        f"Updated {target.institutional_id} (role={target.role}, active={target.is_active})",
    )
    return Response({"user": serialize_user(target)})


@api_view(["GET", "POST"])
@require_auth(["ADMIN", "FINANCE_OFFICER", "FACULTY", "EXAM_OFFICE"])
def admin_departments_view(request):
    """List institutional academic/administrative departments or create a new department (Admin)."""
    if request.method == "GET":
        depts = []
        for d in Department.objects.all():
            users_cnt = CampusUser.objects.filter(department=d.code).count()
            sec_cnt = CourseSection.objects.filter(department=d.code).count()
            spent = BudgetExpense.objects.filter(
                department=d, status__in=["APPROVED", "DISBURSED"]
            ).aggregate(s=Sum("amount"))["s"] or Decimal("0.00")
            depts.append({
                "id": str(d.id),
                "code": d.code,
                "name": d.name,
                "faculty_school": d.faculty_school,
                "head_title": d.head_title,
                "annual_budget": float(d.annual_budget),
                "utilized_budget": float(spent),
                "tuition_per_credit": float(d.tuition_per_credit),
                "building_wing": d.building_wing,
                "member_count": users_cnt,
                "section_count": sec_cnt,
            })
        return Response({"departments": depts})

    if request.campus_user.role != "ADMIN":
        return Response({"error": "Only Central Administration can configure departments."}, status=403)

    code = (request.data.get("code") or "").strip().upper()
    name = (request.data.get("name") or "").strip()
    if not code or not name:
        return Response({"error": "Department code and name are required."}, status=400)
    if Department.objects.filter(code=code).exists():
        return Response({"error": f"Department '{code}' already exists."}, status=409)

    dept = Department.objects.create(
        code=code,
        name=name,
        faculty_school=(request.data.get("faculty_school") or "School of Arts & Sciences").strip(),
        head_title=(request.data.get("head_title") or f"Chair, Department of {code}").strip(),
        annual_budget=Decimal(str(request.data.get("annual_budget") or "2500000")),
        tuition_per_credit=Decimal(str(request.data.get("tuition_per_credit") or "6500")),
        building_wing=(request.data.get("building_wing") or "Main Academic Block").strip(),
    )
    log_audit(request.campus_user, "ADMIN_CREATE_DEPT", "Department", f"Created department {code} - {name}")
    return Response({"id": str(dept.id), "code": dept.code}, status=201)


@api_view(["POST"])
@require_auth(["ADMIN", "FACILITY_STAFF"])
def admin_classrooms_view(request):
    """Register a new classroom or laboratory facility."""
    room_number = (request.data.get("room_number") or "").strip().upper()
    building = (request.data.get("building") or "Academic Block").strip()
    floor = (request.data.get("floor") or "3rd Floor").strip()
    seat_capacity = int(request.data.get("seat_capacity") or 40)
    is_lab = bool(request.data.get("is_lab_facility", False))
    qr_tag = (request.data.get("qr_code_tag") or f"QR-{room_number}").strip().upper()

    if not room_number:
        return Response({"error": "Room number is required."}, status=400)
    if Classroom.objects.filter(Q(room_number=room_number) | Q(qr_code_tag=qr_tag)).exists():
        return Response({"error": "Room number or QR code tag already exists."}, status=409)

    room = Classroom.objects.create(
        room_number=room_number,
        building=building,
        floor=floor,
        seat_capacity=seat_capacity,
        is_lab_facility=is_lab,
        has_projector=bool(request.data.get("has_projector", True)),
        has_ac=bool(request.data.get("has_ac", True)),
        qr_code_tag=qr_tag,
    )
    log_audit(request.campus_user, "CREATE_CLASSROOM", "Classroom", f"Added {room_number} ({building}, seats={seat_capacity})")
    return Response({"id": str(room.id), "room_number": room.room_number}, status=201)


@api_view(["POST"])
@require_auth(["ADMIN"])
def admin_sections_view(request):
    """Create a new academic course section assigned to faculty and classroom."""
    course_code = (request.data.get("course_code") or "").strip().upper()
    course_title = (request.data.get("course_title") or "").strip()
    department = (request.data.get("department") or "CSE").strip().upper()
    credits = Decimal(str(request.data.get("credits") or "3.0"))
    section_number = int(request.data.get("section_number") or 1)
    semester = (request.data.get("semester") or "Current Term").strip()
    capacity = int(request.data.get("capacity") or 45)
    schedule_slot = (request.data.get("schedule_slot") or "ST 11:20 - 12:50").strip()
    faculty_id = request.data.get("faculty_id")
    classroom_id = request.data.get("classroom_id")

    if not course_code or not course_title or not faculty_id:
        return Response({"error": "Course code, title, and assigned faculty are required."}, status=400)

    faculty = CampusUser.objects.filter(id=faculty_id, role__in=["FACULTY", "ADMIN"]).first()
    if not faculty:
        return Response({"error": "Assigned instructor not found."}, status=404)
    classroom = Classroom.objects.filter(id=classroom_id).first() if classroom_id else None

    if CourseSection.objects.filter(course_code=course_code, section_number=section_number, semester=semester).exists():
        return Response({"error": f"{course_code} Section {section_number} already exists for {semester}."}, status=409)

    sec = CourseSection.objects.create(
        course_code=course_code,
        course_title=course_title,
        department=department,
        credits=credits,
        section_number=section_number,
        semester=semester,
        capacity=capacity,
        schedule_slot=schedule_slot,
        faculty=faculty,
        classroom=classroom,
    )
    log_audit(request.campus_user, "ADMIN_CREATE_SECTION", "CourseSection", f"Created {course_code} Sec {section_number:02d}")
    return Response({"id": str(sec.id), "course_code": sec.course_code}, status=201)


@api_view(["PATCH", "DELETE"])
@require_auth(["ADMIN"])
def admin_section_detail(request, section_id):
    """Reassign faculty instructor, classroom, schedule slot, or capacity for an existing course section."""
    sec = CourseSection.objects.filter(id=section_id).first()
    if not sec:
        return Response({"error": "Course section not found."}, status=404)

    if request.method == "DELETE":
        ref = f"{sec.course_code} Sec {sec.section_number:02d}"
        sec.delete()
        log_audit(request.campus_user, "ADMIN_DELETE_SECTION", "CourseSection", f"Deleted {ref}")
        return Response({"deleted": True})

    data = request.data
    if data.get("faculty_id"):
        fac = CampusUser.objects.filter(id=data["faculty_id"], role__in=["FACULTY", "ADMIN"]).first()
        if not fac:
            return Response({"error": "Assigned faculty not found."}, status=404)
        sec.faculty = fac
    if "classroom_id" in data:
        sec.classroom = Classroom.objects.filter(id=data["classroom_id"]).first() if data["classroom_id"] else None
    if data.get("schedule_slot"):
        sec.schedule_slot = str(data["schedule_slot"]).strip()
    if data.get("capacity"):
        sec.capacity = int(data["capacity"])
    sec.save()

    log_audit(
        request.campus_user,
        "ADMIN_UPDATE_SECTION",
        "CourseSection",
        f"Updated {sec.course_code} Sec {sec.section_number:02d} -> Faculty={sec.faculty.institutional_id}",
    )
    return Response({"updated": True, "faculty_name": sec.faculty.full_name})


@api_view(["POST"])
@require_auth(["ADMIN"])
def admin_unenroll_student(request):
    """Drop a student from a course section if grades are not controller-locked."""
    student_id = request.data.get("student_id")
    section_id = request.data.get("section_id")
    enr = Enrollment.objects.filter(student_id=student_id, section_id=section_id).select_related("student", "section").first()
    if not enr:
        return Response({"error": "Enrollment record not found."}, status=404)
    if GradeRecord.objects.filter(student_id=student_id, section_id=section_id, lock_status="CONTROLLER_LOCKED").exists():
        return Response({"error": "Cannot drop enrollment after grades are controller-locked."}, status=409)
    with transaction.atomic():
        GradeRecord.objects.filter(student_id=student_id, section_id=section_id).delete()
        ref = f"{enr.student.institutional_id} dropped {enr.section.course_code}"
        enr.delete()
        log_audit(request.campus_user, "ADMIN_DROP_ENROLLMENT", "Enrollment", ref)
    return Response({"dropped": True})


@api_view(["POST"])
@require_auth(["ADMIN"])
def unlock_section_grades(request):
    """Central Administration emergency override to unlock controller-locked section grades."""
    section_id = request.data.get("section_id")
    reason = (request.data.get("reason") or "").strip()
    if not reason:
        return Response({"error": "An official audit reason is mandatory to unlock grades."}, status=400)

    qs = GradeRecord.objects.filter(section_id=section_id, lock_status="CONTROLLER_LOCKED").select_related("student")
    if not qs.exists():
        return Response({"error": "No controller-locked grade records found for that section."}, status=404)

    students = list({g.student for g in qs})
    with transaction.atomic():
        count = qs.update(lock_status="CHAIR_ENDORSED", locked_by=None, locked_at=None)
        for stu in students:
            recompute_student_cgpa(stu)
        log_audit(
            request.campus_user,
            "ADMIN_UNLOCK_GRADES",
            "GradeRecord",
            f"Emergency unlock section={section_id} ({count} rows): {reason}",
        )
    return Response({"unlocked": True, "count": count})


@api_view(["POST"])
@require_auth(["ADMIN", "EXAM_OFFICE"])
def recalculate_cgpas(request):
    """Recompute credit-weighted CGPA for all enrolled students."""
    students = list(CampusUser.objects.filter(role="STUDENT"))
    with transaction.atomic():
        for stu in students:
            recompute_student_cgpa(stu)
        log_audit(request.campus_user, "RECOMPUTE_ALL_CGPA", "CampusUser", f"Synchronized CGPA for {len(students)} student(s)")
    return Response({"updated_students": len(students)})
