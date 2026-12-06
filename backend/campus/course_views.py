import datetime
import os
import re
import uuid
from decimal import Decimal

from django.conf import settings
from django.db import transaction
from rest_framework.decorators import api_view
from rest_framework.response import Response

from .auth_utils import log_audit, require_auth
from .helpers import (
    compute_admit_clearance_for_student,
    enroll_student_with_grade,
    sync_student_tuition_invoice,
)
from .models import (
    AssignmentSubmission,
    AttendanceRecord,
    AttendanceSession,
    CampusUser,
    Classroom,
    CourseMaterial,
    CourseSection,
    Enrollment,
    GradeRecord,
)


def _serialize_submission(s: AssignmentSubmission):
    return {
        "id": str(s.id),
        "student_id": s.student.institutional_id,
        "student_name": s.student.full_name,
        "submission_text": s.submission_text,
        "attachment_url": s.attachment_url,
        "attachment_name": s.attachment_name,
        "status": s.status,
        "faculty_feedback": s.faculty_feedback,
        "submitted_at": s.submitted_at.isoformat(),
    }


def _serialize_material(m: CourseMaterial, user=None):
    data = {
        "id": str(m.id),
        "section_id": str(m.section.id),
        "course_code": m.section.course_code,
        "course_title": m.section.course_title,
        "section_number": m.section.section_number,
        "uploaded_by": m.uploaded_by.full_name,
        "uploaded_by_id": str(m.uploaded_by.id),
        "title": m.title,
        "material_type": m.material_type,
        "description": m.description,
        "attachment_url": m.attachment_url,
        "attachment_name": m.attachment_name,
        "external_link": m.external_link,
        "due_date": str(m.due_date) if m.due_date else None,
        "created_at": m.created_at.isoformat(),
        "my_submission": None,
        "submissions": [],
        "submissions_count": m.submissions.count(),
    }
    if user and user.role == "STUDENT":
        sub = m.submissions.filter(student=user).first()
        data["my_submission"] = _serialize_submission(sub) if sub else None
    elif user and user.role in ("FACULTY", "ADMIN", "EXAM_OFFICE"):
        data["submissions"] = [_serialize_submission(s) for s in m.submissions.select_related("student").all()]
    return data


@api_view(["GET"])
@require_auth()
def course_catalog(request):
    """List ALL active university course sections with enrollment status for the signed-in user."""
    user = request.campus_user
    enrolled_ids = set()
    if user.role == "STUDENT":
        enrolled_ids = set(Enrollment.objects.filter(student=user).values_list("section_id", flat=True))

    sections = CourseSection.objects.select_related("faculty", "classroom").all()
    items = []
    for sec in sections:
        enr_cnt = Enrollment.objects.filter(section=sec).count()
        mat_cnt = CourseMaterial.objects.filter(section=sec).count()
        items.append({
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
            "faculty_email": sec.faculty.official_email,
            "faculty_office": sec.faculty.office_room,
            "room": sec.classroom.room_number if sec.classroom else "TBA",
            "building": sec.classroom.building if sec.classroom else "",
            "enrolled_count": enr_cnt,
            "capacity": sec.capacity,
            "seats_available": max(0, sec.capacity - enr_cnt),
            "materials_count": mat_cnt,
            "is_enrolled": sec.id in enrolled_ids,
            "taught_by_me": sec.faculty_id == user.id,
        })
    return Response({"courses": items})


@api_view(["POST"])
@require_auth(["STUDENT", "FACULTY", "ADMIN"])
def self_enroll_course(request, section_id):
    """Allow a Student to self-enroll or Faculty/Admin to enroll a Student into their section."""
    user = request.campus_user
    sec = CourseSection.objects.filter(id=section_id).first()
    if not sec:
        return Response({"error": "Course section not found."}, status=404)

    target_student = user
    if user.role in ("ADMIN", "FACULTY"):
        if user.role == "FACULTY" and sec.faculty_id != user.id:
            return Response({"error": "Faculty can only enroll students into sections they teach."}, status=403)
        stu_id = request.data.get("student_id")
        target_student = CampusUser.objects.filter(id=stu_id, role="STUDENT").first()
        if not target_student:
            return Response({"error": "Target student account not found."}, status=404)

    already = Enrollment.objects.filter(student=target_student, section=sec).exists()
    if already:
        return Response({"enrolled": True, "created": False, "message": "Already enrolled in this section."})

    if Enrollment.objects.filter(section=sec).count() >= sec.capacity:
        return Response({"error": f"{sec.course_code} (Sec {sec.section_number:02d}) is already at full capacity."}, status=409)

    with transaction.atomic():
        _, created = enroll_student_with_grade(target_student, sec)
        sync_student_tuition_invoice(target_student, semester="Current Term", created_by=user)
        log_audit(
            user,
            "COURSE_ENROLLMENT",
            "Enrollment",
            f"{target_student.institutional_id} enrolled in {sec.course_code} (Sec {sec.section_number:02d})",
        )
    return Response({"enrolled": True, "created": created, "message": f"Enrolled {target_student.full_name} in {sec.course_code}!"}, status=201)


@api_view(["POST"])
@require_auth(["STUDENT", "FACULTY", "ADMIN"])
def self_drop_course(request, section_id):
    """Drop a course enrollment (Student self-drop or Faculty/Admin on own section) before grade lock."""
    user = request.campus_user
    sec = CourseSection.objects.filter(id=section_id).first()
    if not sec:
        return Response({"error": "Course section not found."}, status=404)

    target_student = user
    if user.role in ("ADMIN", "FACULTY"):
        if user.role == "FACULTY" and sec.faculty_id != user.id:
            return Response({"error": "Faculty can only drop students from sections they teach."}, status=403)
        stu_id = request.data.get("student_id")
        if not stu_id:
            return Response({"error": "student_id is required."}, status=400)
        target_student = CampusUser.objects.filter(id=stu_id, role="STUDENT").first()
        if not target_student:
            return Response({"error": "Student not found."}, status=404)

    enr = Enrollment.objects.filter(student=target_student, section_id=section_id).select_related("section").first()
    if not enr:
        return Response({"error": "Enrollment record not found."}, status=404)

    if GradeRecord.objects.filter(student=target_student, section_id=section_id, lock_status="CONTROLLER_LOCKED").exists():
        return Response({"error": "Cannot drop after final grades are controller-locked."}, status=409)

    with transaction.atomic():
        code = enr.section.course_code
        GradeRecord.objects.filter(student=target_student, section_id=section_id).delete()
        enr.delete()
        sync_student_tuition_invoice(target_student, semester="Current Term", created_by=user)
        log_audit(user, "COURSE_DROP", "Enrollment", f"{target_student.institutional_id} dropped {code}")
    return Response({"dropped": True, "message": f"Dropped {target_student.full_name} from {code}."})


@api_view(["POST"])
@require_auth(["FACULTY", "ADMIN"])
def offer_course_section(request):
    """Allow Faculty (for self) or Admin (for any Faculty) to launch a new course section."""
    user = request.campus_user
    course_code = (request.data.get("course_code") or "").strip().upper()
    course_title = (request.data.get("course_title") or "").strip()
    department = (request.data.get("department") or user.department or "CSE").strip().upper()
    credits = Decimal(str(request.data.get("credits") or "3.0"))
    section_number = int(request.data.get("section_number") or 1)
    semester = (request.data.get("semester") or "Current Term").strip()
    capacity = int(request.data.get("capacity") or 45)
    schedule_slot = (request.data.get("schedule_slot") or "ST 11:20 - 12:50").strip()
    classroom_id = request.data.get("classroom_id")

    if not course_code or not course_title:
        return Response({"error": "Course code and course title are required."}, status=400)

    faculty = user
    if user.role == "ADMIN" and request.data.get("faculty_id"):
        faculty = CampusUser.objects.filter(id=request.data.get("faculty_id"), role__in=["FACULTY", "ADMIN"]).first()
        if not faculty:
            return Response({"error": "Assigned faculty not found."}, status=404)

    classroom = Classroom.objects.filter(id=classroom_id).first() if classroom_id else Classroom.objects.first()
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
    log_audit(user, "OFFER_COURSE_SECTION", "CourseSection", f"{course_code} Sec {section_number:02d} ({faculty.institutional_id})")
    return Response({"id": str(sec.id), "course_code": sec.course_code}, status=201)


@api_view(["GET"])
@require_auth(["FACULTY", "ADMIN", "EXAM_OFFICE", "FINANCE_OFFICER", "FACILITY_STAFF"])
def section_roster(request, section_id):
    """Cross-connected view of enrolled students, attendance %, grades & financial clearance for a section."""
    sec = CourseSection.objects.filter(id=section_id).select_related("faculty", "classroom").first()
    if not sec:
        return Response({"error": "Course section not found."}, status=404)
    can_manage = request.campus_user.role == "ADMIN" or sec.faculty_id == request.campus_user.id

    total_cls = AttendanceSession.objects.filter(section=sec).count()
    enrolls = Enrollment.objects.filter(section=sec).select_related("student")
    roster = []
    for enr in enrolls:
        stu = enr.student
        pres = AttendanceRecord.objects.filter(
            session__section=sec, student=stu, status__in=["PRESENT", "LATE"]
        ).count()
        att_pct = round((pres / total_cls * 100), 1) if total_cls else 100.0
        gr = GradeRecord.objects.filter(section=sec, student=stu).first()
        clearance = compute_admit_clearance_for_student(stu)
        roster.append({
            "student_id": str(stu.id),
            "institutional_id": stu.institutional_id,
            "full_name": stu.full_name,
            "official_email": stu.official_email,
            "department": stu.department,
            "attendance_pct": att_pct,
            "total_score": float(gr.total_score) if gr else 0.0,
            "letter_grade": gr.letter_grade if gr else "I",
            "lock_status": gr.lock_status if gr else "DRAFT",
            "financial_cleared": clearance["financial_cleared"],
            "balance_due": clearance["balance_due"],
        })
    return Response({
        "section": {
            "id": str(sec.id),
            "course_code": sec.course_code,
            "course_title": sec.course_title,
            "section_number": sec.section_number,
            "faculty_name": sec.faculty.full_name,
            "faculty_email": sec.faculty.official_email,
        },
        "can_manage": can_manage,
        "roster": roster,
    })


@api_view(["GET", "POST"])
@require_auth()
def materials_view(request):
    """List or upload course materials, slides, assignments, tasks, and updates across sections."""
    user = request.campus_user
    if request.method == "GET":
        qs = CourseMaterial.objects.select_related("section", "uploaded_by").prefetch_related("submissions__student").all()
        if user.role == "STUDENT":
            sec_ids = Enrollment.objects.filter(student=user).values_list("section_id", flat=True)
            qs = qs.filter(section_id__in=sec_ids)
        elif user.role == "FACULTY":
            qs = qs.filter(section__faculty=user)
        section_id = request.GET.get("section_id")
        if section_id:
            qs = qs.filter(section_id=section_id)
        return Response({"materials": [_serialize_material(m, user=user) for m in qs]})

    if user.role not in ("FACULTY", "ADMIN"):
        return Response({"error": "Only Faculty or Administration can upload course materials."}, status=403)

    section_id = request.data.get("section_id")
    title = (request.data.get("title") or "").strip()
    mat_type = request.data.get("material_type") or "LECTURE_SLIDE"
    description = (request.data.get("description") or "").strip()
    external_link = (request.data.get("external_link") or "").strip()
    due_str = (request.data.get("due_date") or "").strip()

    if not section_id or not title:
        return Response({"error": "Course section and material title are required."}, status=400)

    sec = CourseSection.objects.filter(id=section_id).first()
    if not sec:
        return Response({"error": "Course section not found."}, status=404)
    if user.role == "FACULTY" and sec.faculty_id != user.id:
        return Response({"error": "You can only upload materials to your own taught course sections."}, status=403)

    due_dt = None
    if due_str:
        try:
            due_dt = datetime.date.fromisoformat(due_str)
        except ValueError:
            return Response({"error": "Invalid due date format (use YYYY-MM-DD)."}, status=400)

    attachment_url = ""
    attachment_name = ""
    if "file" in request.FILES:
        f = request.FILES["file"]
        upload_dir = os.path.join(settings.MEDIA_ROOT, "course_materials")
        os.makedirs(upload_dir, exist_ok=True)
        clean_name = re.sub(r"[^A-Za-z0-9._-]+", "_", os.path.basename(f.name))
        stored_name = f"{sec.course_code}_{uuid.uuid4().hex[:6]}_{clean_name}"
        dest_path = os.path.join(upload_dir, stored_name)
        with open(dest_path, "wb+") as dest:
            for chunk in f.chunks():
                dest.write(chunk)
        attachment_url = f"/media/course_materials/{stored_name}"
        attachment_name = f.name

    mat = CourseMaterial.objects.create(
        section=sec,
        uploaded_by=user,
        title=title,
        material_type=mat_type,
        description=description,
        attachment_url=attachment_url,
        attachment_name=attachment_name,
        external_link=external_link,
        due_date=due_dt,
    )
    log_audit(
        user,
        "UPLOAD_COURSE_MATERIAL",
        "CourseMaterial",
        f"{sec.course_code} Sec {sec.section_number:02d}: {title} ({mat_type})",
    )
    return Response({"material": _serialize_material(mat, user=user)}, status=201)


@api_view(["POST"])
@require_auth(["STUDENT"])
def submit_assignment(request, material_id):
    """Allow an enrolled Student to submit an answer text and/or file for a Faculty task/assignment."""
    user = request.campus_user
    mat = CourseMaterial.objects.select_related("section").filter(id=material_id).first()
    if not mat:
        return Response({"error": "Task or assignment not found."}, status=404)
    if not Enrollment.objects.filter(student=user, section=mat.section).exists():
        return Response({"error": "You must be enrolled in this course to submit."}, status=403)

    text = (request.data.get("submission_text") or "").strip()
    attachment_url = ""
    attachment_name = ""
    if "file" in request.FILES:
        f = request.FILES["file"]
        upload_dir = os.path.join(settings.MEDIA_ROOT, "submissions")
        os.makedirs(upload_dir, exist_ok=True)
        clean_name = re.sub(r"[^A-Za-z0-9._-]+", "_", os.path.basename(f.name))
        stored_name = f"{mat.section.course_code}_{user.institutional_id}_{uuid.uuid4().hex[:6]}_{clean_name}"
        dest_path = os.path.join(upload_dir, stored_name)
        with open(dest_path, "wb+") as dest:
            for chunk in f.chunks():
                dest.write(chunk)
        attachment_url = f"/media/submissions/{stored_name}"
        attachment_name = f.name

    if not text and not attachment_url:
        return Response({"error": "Enter your submission answer/link or attach a file."}, status=400)

    from django.utils import timezone
    sub, _ = AssignmentSubmission.objects.get_or_create(material=mat, student=user)
    if text:
        sub.submission_text = text
    if attachment_url:
        sub.attachment_url = attachment_url
        sub.attachment_name = attachment_name
    sub.status = "SUBMITTED"
    sub.submitted_at = timezone.now()
    sub.save()

    log_audit(user, "SUBMIT_ASSIGNMENT", "AssignmentSubmission", f"{user.institutional_id} -> {mat.section.course_code}: {mat.title}")
    return Response({"submission": _serialize_submission(sub)}, status=201)


@api_view(["POST"])
@require_auth(["FACULTY", "ADMIN"])
def review_submission(request, sub_id):
    """Allow course Faculty or Admin to review and give feedback on a student's submission."""
    sub = AssignmentSubmission.objects.select_related("material__section", "student").filter(id=sub_id).first()
    if not sub:
        return Response({"error": "Submission not found."}, status=404)
    if request.campus_user.role == "FACULTY" and sub.material.section.faculty_id != request.campus_user.id:
        return Response({"error": "Only the section faculty can review this submission."}, status=403)

    sub.status = "REVIEWED"
    sub.faculty_feedback = (request.data.get("faculty_feedback") or "Reviewed & Accepted").strip()
    sub.save()
    log_audit(request.campus_user, "REVIEW_SUBMISSION", "AssignmentSubmission", f"{sub.student.institutional_id}: {sub.material.title}")
    return Response({"submission": _serialize_submission(sub)})


@api_view(["DELETE"])
@require_auth(["FACULTY", "ADMIN"])
def material_detail(request, material_id):
    """Remove a previously uploaded course material."""
    mat = CourseMaterial.objects.select_related("section").filter(id=material_id).first()
    if not mat:
        return Response({"error": "Course material not found."}, status=404)
    if request.campus_user.role == "FACULTY" and mat.uploaded_by_id != request.campus_user.id and mat.section.faculty_id != request.campus_user.id:
        return Response({"error": "Not authorized to delete this material."}, status=403)
    ref = f"{mat.section.course_code}: {mat.title}"
    mat.delete()
    log_audit(request.campus_user, "DELETE_COURSE_MATERIAL", "CourseMaterial", ref)
    return Response({"deleted": True})
