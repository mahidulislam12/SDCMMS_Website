import datetime
import random
from decimal import Decimal

from django.db import transaction
from django.utils import timezone

from .models import (
    AttendanceRecord,
    AttendanceSession,
    CampusUser,
    Classroom,
    CourseSection,
    Department,
    Enrollment,
    FeeInvoice,
    GradeRecord,
)


def serialize_user(u: CampusUser):
    """Return a clean, password-safe dictionary representation of a CampusUser."""
    return {
        "id": str(u.id),
        "full_name": u.full_name,
        "official_email": u.official_email,
        "role": u.role,
        "institutional_id": u.institutional_id,
        "department": u.department,
        "program": u.program,
        "phone": u.phone,
        "designation": u.designation,
        "office_room": u.office_room,
        "current_cgpa": float(u.current_cgpa),
        "is_active": u.is_active,
        "has_security_question": bool(u.security_question and u.security_answer_hash),
        "security_question": u.security_question,
        "created_at": u.created_at.isoformat() if u.created_at else None,
    }


def compute_letter_grade(total: float):
    """Map numeric total score (0-100) to IUB grading scale."""
    scale = [
        (90, "A", 4.00),
        (85, "A-", 3.70),
        (80, "B+", 3.30),
        (75, "B", 3.00),
        (70, "B-", 2.70),
        (65, "C+", 2.30),
        (60, "C", 2.00),
        (55, "C-", 1.70),
        (50, "D+", 1.30),
        (45, "D", 1.00),
    ]
    for threshold, letter, pts in scale:
        if total >= threshold:
            return letter, pts
    return "F", 0.00


def enroll_student_with_grade(student: CampusUser, section: CourseSection):
    """Create Enrollment and matching initial GradeRecord in one atomic step."""
    with transaction.atomic():
        enr, created = Enrollment.objects.get_or_create(student=student, section=section)
        GradeRecord.objects.get_or_create(section=section, student=student)
    return enr, created


def recompute_student_cgpa(student: CampusUser) -> Decimal:
    """Recompute credit-weighted CGPA across all controller-locked grade records."""
    locked_grades = GradeRecord.objects.filter(
        student=student, lock_status="CONTROLLER_LOCKED"
    ).select_related("section")
    total_weighted = Decimal("0.00")
    total_credits = Decimal("0.00")
    for gr in locked_grades:
        cr = gr.section.credits or Decimal("3.0")
        total_weighted += Decimal(str(gr.grade_points)) * cr
        total_credits += cr

    cgpa = (total_weighted / total_credits).quantize(Decimal("0.01")) if total_credits > 0 else Decimal("0.00")
    student.current_cgpa = cgpa
    student.save(update_fields=["current_cgpa"])
    return cgpa


def get_student_gpa_summary(student: CampusUser):
    """Return official locked CGPA alongside live provisional GPA from faculty-entered marks."""
    records = list(GradeRecord.objects.filter(student=student).select_related("section"))
    prov_weighted = Decimal("0.00")
    prov_credits = Decimal("0.00")
    graded_count = 0
    locked_count = 0
    for gr in records:
        if gr.lock_status == "CONTROLLER_LOCKED":
            locked_count += 1
        if gr.lock_status != "DRAFT" or gr.total_score > 0:
            graded_count += 1
            cr = gr.section.credits or Decimal("3.0")
            prov_weighted += Decimal(str(gr.grade_points)) * cr
            prov_credits += cr

    provisional_gpa = float((prov_weighted / prov_credits).quantize(Decimal("0.01"))) if prov_credits > 0 else 0.0
    return {
        "official_cgpa": float(student.current_cgpa),
        "provisional_gpa": provisional_gpa,
        "graded_count": graded_count,
        "locked_count": locked_count,
        "enrolled_count": len(records),
    }


def get_student_financial_summary(student: CampusUser):
    """Compute billed, waived, paid, and remaining fee balance for a student."""
    invoices = FeeInvoice.objects.filter(student=student)
    gross = sum((inv.gross_amount for inv in invoices), Decimal("0.00"))
    waived = sum((inv.waiver_amount for inv in invoices), Decimal("0.00"))
    paid = sum((inv.paid_amount for inv in invoices), Decimal("0.00"))
    due = max(Decimal("0.00"), gross - waived - paid)
    return {
        "total_billed": float(gross),
        "total_waived": float(waived),
        "total_paid": float(paid),
        "balance_due": float(due),
        "is_financially_cleared": due <= Decimal("0.00"),
        "invoice_count": invoices.count(),
    }


def compute_admit_clearance_for_student(student: CampusUser):
    """Calculate financial & per-course attendance eligibility for Exam Admit Card verification."""
    fin = get_student_financial_summary(student)
    enr_secs = [e.section for e in Enrollment.objects.filter(student=student).select_related("section")]
    course_checks = []
    for sec in enr_secs:
        tot = AttendanceSession.objects.filter(section=sec).count()
        pres = AttendanceRecord.objects.filter(
            session__section=sec, student=student, status__in=["PRESENT", "LATE"]
        ).count()
        att_pct = round((pres / tot * 100), 1) if tot else 100.0
        att_ok = att_pct >= 75.0 or tot == 0
        course_checks.append({
            "student_code": student.institutional_id,
            "student_name": student.full_name,
            "course_code": sec.course_code,
            "course_title": sec.course_title,
            "attendance_pct": att_pct,
            "attendance_cleared": att_ok,
            "financial_cleared": fin["is_financially_cleared"],
            "balance_due": fin["balance_due"],
            "admit_eligible": att_ok and fin["is_financially_cleared"],
        })
    return {
        "financial_cleared": fin["is_financially_cleared"],
        "balance_due": fin["balance_due"],
        "courses": course_checks,
    }


def sync_student_tuition_invoice(student: CampusUser, semester: str = "Current Term", created_by=None):
    """Create or recalculate an unpaid semester tuition invoice from live enrolled credits."""
    if student.role != "STUDENT":
        return None
    enrollments = Enrollment.objects.filter(student=student).select_related("section")
    total_credits = sum((e.section.credits or Decimal("3.0")) for e in enrollments)
    if total_credits <= 0:
        return None

    dept = Department.objects.filter(code=student.department).first()
    per_credit = dept.tuition_per_credit if dept else Decimal("6500.00")
    tuition_fee = (total_credits * per_credit) + Decimal("3500.00")
    desc = f"Semester Tuition & Registration ({float(total_credits):g} Credits + Lab/Campus Fee)"

    existing = FeeInvoice.objects.filter(student=student, semester=semester, category="TUITION").first()
    if existing:
        if existing.status == "UNPAID" and existing.paid_amount == Decimal("0.00"):
            existing.gross_amount = tuition_fee
            existing.description = desc
            existing.save(update_fields=["gross_amount", "description"])
        return existing

    for _ in range(10):
        inv_no = f"INV-{timezone.localdate().year}-{random.randint(10000, 99999)}"
        if not FeeInvoice.objects.filter(invoice_no=inv_no).exists():
            break

    return FeeInvoice.objects.create(
        invoice_no=inv_no,
        student=student,
        semester=semester,
        category="TUITION",
        description=desc,
        gross_amount=tuition_fee,
        due_date=timezone.localdate() + datetime.timedelta(days=21),
        created_by=created_by,
    )


def issue_semester_tuition_invoice(student: CampusUser, semester: str = "Current Term", created_by=None):
    """Backward-compatible wrapper for initial or batch semester tuition billing."""
    return sync_student_tuition_invoice(student, semester=semester, created_by=created_by)


def provision_starter_section_for_faculty(faculty: CampusUser):
    """Ensure a newly registered Faculty member starts with one active departmental course section."""
    if faculty.role != "FACULTY" or CourseSection.objects.filter(faculty=faculty).exists():
        return None
    dept_prefix = (faculty.department or "CSE").strip().upper()[:6] or "CSE"
    room = Classroom.objects.first()
    for num in range(201, 299):
        code = f"{dept_prefix}{num}"
        if not CourseSection.objects.filter(course_code=code, section_number=1, semester="Current Term").exists():
            return CourseSection.objects.create(
                course_code=code,
                course_title=f"{dept_prefix} Departmental Seminar & Special Topics ({num})",
                department=dept_prefix,
                credits=Decimal("3.0"),
                section_number=1,
                semester="Current Term",
                capacity=45,
                schedule_slot="ST 02:30 - 04:00",
                faculty=faculty,
                classroom=room,
            )
    return None

