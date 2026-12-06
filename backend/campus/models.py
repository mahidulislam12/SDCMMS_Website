import uuid
from django.db import models
from django.utils import timezone


class CampusUser(models.Model):
    ROLE_CHOICES = [
        ("ADMIN", "University Central Administration"),
        ("FACULTY", "Faculty / Instructor"),
        ("STUDENT", "Student"),
        ("EXAM_OFFICE", "Examination Office"),
        ("FINANCE_OFFICER", "Finance & Accounts Office"),
        ("FACILITY_STAFF", "Facility & Library Staff"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    full_name = models.CharField(max_length=120)
    official_email = models.EmailField(max_length=150, unique=True)
    password_hash = models.CharField(max_length=128)
    role = models.CharField(max_length=24, choices=ROLE_CHOICES, default="STUDENT")
    institutional_id = models.CharField(max_length=40, unique=True)
    department = models.CharField(max_length=64, default="CSE")
    program = models.CharField(max_length=64, blank=True, default="")
    phone = models.CharField(max_length=32, blank=True, default="")
    designation = models.CharField(max_length=64, blank=True, default="")
    office_room = models.CharField(max_length=32, blank=True, default="")
    security_question = models.CharField(max_length=160, blank=True, default="")
    security_answer_hash = models.CharField(max_length=128, blank=True, default="")
    current_cgpa = models.DecimalField(max_digits=3, decimal_places=2, default=0.00)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(default=timezone.now)

    class Meta:
        db_table = "campus_users"
        ordering = ["institutional_id"]

    def __str__(self):
        return f"{self.institutional_id} - {self.full_name} ({self.role})"


class Classroom(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    room_number = models.CharField(max_length=32, unique=True)
    building = models.CharField(max_length=64)
    floor = models.CharField(max_length=16, default="Level 4")
    seat_capacity = models.IntegerField(default=40)
    is_lab_facility = models.BooleanField(default=False)
    has_projector = models.BooleanField(default=True)
    has_ac = models.BooleanField(default=True)
    qr_code_tag = models.CharField(max_length=48, unique=True)

    class Meta:
        db_table = "campus_classrooms"
        ordering = ["room_number"]

    def __str__(self):
        return f"{self.building} - {self.room_number}"


class Department(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    code = models.CharField(max_length=16, unique=True)
    name = models.CharField(max_length=120)
    faculty_school = models.CharField(max_length=80, default="School of Engineering, Technology & Sciences")
    head_title = models.CharField(max_length=80, default="Department Chair")
    annual_budget = models.DecimalField(max_digits=12, decimal_places=2, default=2500000.00)
    tuition_per_credit = models.DecimalField(max_digits=10, decimal_places=2, default=6500.00)
    building_wing = models.CharField(max_length=64, default="Academic Block")
    created_at = models.DateTimeField(default=timezone.now)

    class Meta:
        db_table = "campus_departments"
        ordering = ["code"]

    def __str__(self):
        return f"{self.code} - {self.name}"


class CourseSection(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    course_code = models.CharField(max_length=24)
    course_title = models.CharField(max_length=120)
    department = models.CharField(max_length=24, default="CSE")
    credits = models.DecimalField(max_digits=3, decimal_places=1, default=3.0)
    section_number = models.IntegerField(default=1)
    semester = models.CharField(max_length=32, default="Current Term")
    capacity = models.IntegerField(default=45)
    schedule_slot = models.CharField(max_length=64, default="ST 09:40-11:10")
    faculty = models.ForeignKey(CampusUser, on_delete=models.CASCADE, related_name="taught_sections")
    classroom = models.ForeignKey(Classroom, on_delete=models.SET_NULL, null=True, blank=True, related_name="scheduled_sections")

    class Meta:
        db_table = "campus_course_sections"
        unique_together = ("course_code", "section_number", "semester")
        ordering = ["course_code", "section_number"]

    def __str__(self):
        return f"{self.course_code} (Sec {self.section_number:02d})"


class Enrollment(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    student = models.ForeignKey(CampusUser, on_delete=models.CASCADE, related_name="enrollments")
    section = models.ForeignKey(CourseSection, on_delete=models.CASCADE, related_name="enrollments")
    enrolled_at = models.DateTimeField(default=timezone.now)

    class Meta:
        db_table = "campus_enrollments"
        unique_together = ("student", "section")


class AttendanceSession(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    section = models.ForeignKey(CourseSection, on_delete=models.CASCADE, related_name="attendance_sessions")
    faculty = models.ForeignKey(CampusUser, on_delete=models.CASCADE, related_name="started_sessions")
    rotating_token = models.CharField(max_length=12)
    is_qr_enabled = models.BooleanField(default=True)
    session_date = models.DateField(default=timezone.localdate)
    started_at = models.DateTimeField(default=timezone.now)
    expiration_minutes = models.IntegerField(default=15)
    is_locked = models.BooleanField(default=False)
    locked_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "campus_attendance_sessions"
        ordering = ["-started_at"]


class AttendanceRecord(models.Model):
    STATUS_CHOICES = [
        ("PRESENT", "Present"),
        ("ABSENT", "Absent"),
        ("LATE", "Late"),
        ("FLAGGED", "Proxy Flagged"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    session = models.ForeignKey(AttendanceSession, on_delete=models.CASCADE, related_name="records")
    student = models.ForeignKey(CampusUser, on_delete=models.CASCADE, related_name="attendance_records")
    status = models.CharField(max_length=16, choices=STATUS_CHOICES, default="PRESENT")
    device_fingerprint = models.CharField(max_length=80, blank=True, default="")
    client_ip = models.CharField(max_length=45, blank=True, default="")
    is_manual_override = models.BooleanField(default=False)
    override_reason = models.CharField(max_length=180, blank=True, default="")
    marked_at = models.DateTimeField(default=timezone.now)

    class Meta:
        db_table = "campus_attendance_records"
        unique_together = ("session", "student")
        ordering = ["-marked_at"]


class RoomBooking(models.Model):
    STATUS_CHOICES = [
        ("CONFIRMED", "Confirmed"),
        ("PENDING", "Pending"),
        ("CANCELLED", "Cancelled"),
        ("OVERRIDE_SUSPENDED", "Emergency Override Suspended"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    classroom = models.ForeignKey(Classroom, on_delete=models.CASCADE, related_name="bookings")
    requester = models.ForeignKey(CampusUser, on_delete=models.CASCADE, related_name="room_bookings")
    booking_date = models.DateField()
    start_time = models.TimeField()
    end_time = models.TimeField()
    expected_attendees = models.IntegerField(default=30)
    purpose = models.CharField(max_length=180)
    approval_status = models.CharField(max_length=24, choices=STATUS_CHOICES, default="CONFIRMED")
    gate_pass_code = models.CharField(max_length=32, unique=True)
    created_at = models.DateTimeField(default=timezone.now)

    class Meta:
        db_table = "campus_room_bookings"
        ordering = ["-booking_date", "start_time"]


class ExamSchedule(models.Model):
    EXAM_CHOICES = [
        ("MIDTERM", "Midterm Examination"),
        ("FINAL", "Final Examination"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    section = models.ForeignKey(CourseSection, on_delete=models.CASCADE, related_name="exam_schedules")
    classroom = models.ForeignKey(Classroom, on_delete=models.SET_NULL, null=True, blank=True)
    exam_type = models.CharField(max_length=16, choices=EXAM_CHOICES, default="MIDTERM")
    exam_date = models.DateField()
    time_slot = models.CharField(max_length=48)
    published_by = models.ForeignKey(CampusUser, on_delete=models.SET_NULL, null=True)
    created_at = models.DateTimeField(default=timezone.now)

    class Meta:
        db_table = "campus_exam_schedules"
        ordering = ["exam_date", "time_slot"]


class GradeRecord(models.Model):
    LOCK_CHOICES = [
        ("DRAFT", "Faculty Draft"),
        ("CHAIR_ENDORSED", "Chair Endorsed"),
        ("CONTROLLER_LOCKED", "Two-Tier Controller Locked"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    section = models.ForeignKey(CourseSection, on_delete=models.CASCADE, related_name="grade_records")
    student = models.ForeignKey(CampusUser, on_delete=models.CASCADE, related_name="grade_records")
    continuous_score = models.DecimalField(max_digits=5, decimal_places=2, default=0.00)
    final_exam_score = models.DecimalField(max_digits=5, decimal_places=2, default=0.00)
    total_score = models.DecimalField(max_digits=5, decimal_places=2, default=0.00)
    letter_grade = models.CharField(max_length=4, default="I")
    grade_points = models.DecimalField(max_digits=3, decimal_places=2, default=0.00)
    lock_status = models.CharField(max_length=24, choices=LOCK_CHOICES, default="DRAFT")
    locked_by = models.ForeignKey(CampusUser, on_delete=models.SET_NULL, null=True, blank=True, related_name="locked_grades")
    locked_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "campus_grade_records"
        unique_together = ("section", "student")
        ordering = ["section__course_code", "student__institutional_id"]


class MaintenanceTicket(models.Model):
    CAT_CHOICES = [
        ("ELECTRICAL", "Electrical"),
        ("HVAC", "HVAC / Air Conditioning"),
        ("PLUMBING", "Plumbing"),
        ("NETWORK", "Network / Wi-Fi"),
        ("AUDIO_VISUAL", "Projector / Audio-Visual"),
        ("FURNITURE", "Classroom Furniture"),
    ]
    STATUS_CHOICES = [
        ("OPEN", "Submitted / Open"),
        ("IN_PROGRESS", "Assigned / In Progress"),
        ("ESCALATED", "SLA Escalated"),
        ("PENDING_CONFIRMATION", "Pending Complainant Verification"),
        ("RESOLVED", "Verified & Resolved"),
        ("DISPUTED", "Re-opened / Disputed"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    ticket_code = models.CharField(max_length=24, unique=True)
    reporter = models.ForeignKey(CampusUser, on_delete=models.CASCADE, related_name="reported_tickets")
    classroom = models.ForeignKey(Classroom, on_delete=models.SET_NULL, null=True, blank=True, related_name="tickets")
    location_label = models.CharField(max_length=80)
    category = models.CharField(max_length=24, choices=CAT_CHOICES, default="AUDIO_VISUAL")
    description = models.TextField()
    assigned_staff = models.ForeignKey(CampusUser, on_delete=models.SET_NULL, null=True, blank=True, related_name="assigned_tickets")
    status = models.CharField(max_length=24, choices=STATUS_CHOICES, default="OPEN")
    photo_proof_url = models.CharField(max_length=255, blank=True, default="")
    sla_deadline = models.DateTimeField()
    created_at = models.DateTimeField(default=timezone.now)
    closed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "campus_maintenance_tickets"
        ordering = ["-created_at"]


class LibraryResource(models.Model):
    CAT_CHOICES = [
        ("BOOK", "Academic Book"),
        ("REFERENCE", "Reference Journal"),
        ("LAB_KIT", "Hardware / Lab Kit"),
        ("AV_EQUIPMENT", "Media / Device Asset"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    asset_code = models.CharField(max_length=40, unique=True)
    title = models.CharField(max_length=160)
    author_or_brand = models.CharField(max_length=120)
    category = models.CharField(max_length=24, choices=CAT_CHOICES, default="BOOK")
    total_copies = models.IntegerField(default=5)
    available_copies = models.IntegerField(default=5)
    shelf_location = models.CharField(max_length=64, default="Central Library - Sec B")

    class Meta:
        db_table = "campus_library_resources"
        ordering = ["asset_code"]


class LibraryLoan(models.Model):
    STATUS_CHOICES = [
        ("BORROWED", "Borrowed"),
        ("RETURNED", "Returned"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    resource = models.ForeignKey(LibraryResource, on_delete=models.CASCADE, related_name="loans")
    borrower = models.ForeignKey(CampusUser, on_delete=models.CASCADE, related_name="library_loans")
    borrowed_at = models.DateTimeField(default=timezone.now)
    due_date = models.DateField()
    returned_at = models.DateTimeField(null=True, blank=True)
    status = models.CharField(max_length=16, choices=STATUS_CHOICES, default="BORROWED")

    class Meta:
        db_table = "campus_library_loans"
        ordering = ["-borrowed_at"]


class CampusNotice(models.Model):
    AUDIENCE_CHOICES = [
        ("ALL", "All Campus Users"),
        ("STUDENT", "Students Only"),
        ("FACULTY", "Faculty Only"),
        ("STAFF", "Administrative & Facility Staff"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    author = models.ForeignKey(CampusUser, on_delete=models.CASCADE, related_name="notices")
    section = models.ForeignKey(CourseSection, on_delete=models.CASCADE, null=True, blank=True, related_name="notices")
    title = models.CharField(max_length=160)
    content = models.TextField()
    target_audience = models.CharField(max_length=16, choices=AUDIENCE_CHOICES, default="ALL")
    is_task = models.BooleanField(default=False)
    due_date = models.DateField(null=True, blank=True)
    is_emergency = models.BooleanField(default=False)
    override_date = models.DateField(null=True, blank=True)
    created_at = models.DateTimeField(default=timezone.now)

    class Meta:
        db_table = "campus_notices"
        ordering = ["-is_emergency", "-created_at"]


class AuditLog(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    actor = models.ForeignKey(CampusUser, on_delete=models.SET_NULL, null=True, blank=True)
    actor_email = models.CharField(max_length=150)
    action = models.CharField(max_length=80)
    target_entity = models.CharField(max_length=64)
    details = models.TextField()
    sha256_chain_hash = models.CharField(max_length=64)
    created_at = models.DateTimeField(default=timezone.now)

    class Meta:
        db_table = "campus_audit_logs"
        ordering = ["-created_at"]


class FeeInvoice(models.Model):
    CAT_CHOICES = [
        ("TUITION", "Semester Tuition Fee"),
        ("LAB_FEE", "Laboratory & Computing Fee"),
        ("EXAM_FEE", "Examination & Registration Fee"),
        ("HOSTEL_TRANSPORT", "Hostel & Shuttle Pass Fee"),
        ("LIBRARY_FINE", "Library Overdue / Replacement"),
        ("OTHER", "Administrative Fee"),
    ]
    STATUS_CHOICES = [
        ("UNPAID", "Unpaid"),
        ("PARTIAL", "Partially Paid"),
        ("PAID", "Paid"),
        ("WAIVED", "Scholarship / Waived"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    invoice_no = models.CharField(max_length=32, unique=True)
    student = models.ForeignKey(CampusUser, on_delete=models.CASCADE, related_name="fee_invoices")
    semester = models.CharField(max_length=32, default="Current Term")
    category = models.CharField(max_length=24, choices=CAT_CHOICES, default="TUITION")
    description = models.CharField(max_length=180)
    gross_amount = models.DecimalField(max_digits=11, decimal_places=2)
    waiver_amount = models.DecimalField(max_digits=11, decimal_places=2, default=0.00)
    paid_amount = models.DecimalField(max_digits=11, decimal_places=2, default=0.00)
    status = models.CharField(max_length=16, choices=STATUS_CHOICES, default="UNPAID")
    due_date = models.DateField()
    payment_reference = models.CharField(max_length=64, blank=True, default="")
    paid_at = models.DateTimeField(null=True, blank=True)
    created_by = models.ForeignKey(CampusUser, on_delete=models.SET_NULL, null=True, blank=True, related_name="issued_invoices")
    created_at = models.DateTimeField(default=timezone.now)

    class Meta:
        db_table = "campus_fee_invoices"
        ordering = ["-created_at"]


class BudgetExpense(models.Model):
    TYPE_CHOICES = [
        ("FACULTY_PAYROLL", "Faculty Monthly Payroll"),
        ("STAFF_PAYROLL", "Admin & Support Staff Payroll"),
        ("LAB_EQUIPMENT", "Laboratory & IT Equipment"),
        ("MAINTENANCE_OPEX", "Campus Maintenance & Repairs"),
        ("UTILITIES", "Campus Utilities & Power"),
        ("SCHOLARSHIP_GRANT", "Institutional Scholarship Fund"),
        ("ACADEMIC_EVENT", "Academic Seminar / Convocation"),
    ]
    STATUS_CHOICES = [
        ("PENDING", "Pending Approval"),
        ("APPROVED", "Approved"),
        ("DISBURSED", "Disbursed / Settled"),
        ("REJECTED", "Rejected"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    voucher_no = models.CharField(max_length=32, unique=True)
    department = models.ForeignKey(Department, on_delete=models.SET_NULL, null=True, blank=True, related_name="expenses")
    expense_type = models.CharField(max_length=24, choices=TYPE_CHOICES, default="MAINTENANCE_OPEX")
    payee_or_vendor = models.CharField(max_length=120)
    recipient_user = models.ForeignKey(CampusUser, on_delete=models.SET_NULL, null=True, blank=True, related_name="payroll_disbursements")
    amount = models.DecimalField(max_digits=12, decimal_places=2)
    fiscal_period = models.CharField(max_length=32, default="Current Fiscal Term")
    description = models.CharField(max_length=200)
    status = models.CharField(max_length=16, choices=STATUS_CHOICES, default="PENDING")
    requested_by = models.ForeignKey(CampusUser, on_delete=models.SET_NULL, null=True, blank=True, related_name="requested_expenses")
    approved_by = models.ForeignKey(CampusUser, on_delete=models.SET_NULL, null=True, blank=True, related_name="approved_expenses")
    created_at = models.DateTimeField(default=timezone.now)

    class Meta:
        db_table = "campus_budget_expenses"
        ordering = ["-created_at"]


class CampusServiceRequest(models.Model):
    TYPE_CHOICES = [
        ("OFFICIAL_TRANSCRIPT", "Official Transcript & Grade Sheet"),
        ("BONAFIDE_CERT", "Bonafide / Studentship Certificate"),
        ("ID_CARD", "University ID Card Issue / Replacement"),
        ("COURSE_ADD_DROP", "Course Add / Drop Authorization"),
        ("SCHOLARSHIP_WAIVER", "Tuition Waiver / Financial Aid Review"),
        ("TRANSPORT_PASS", "Campus Shuttle & Transport Pass"),
        ("HOSTEL_ALLOCATION", "Residential Hall / Hostel Seat"),
        ("FACULTY_LEAVE", "Faculty / Staff Official Leave"),
        ("IT_ACCESS", "Institutional Email / LMS / Network Support"),
    ]
    STATUS_CHOICES = [
        ("PENDING", "Submitted / Pending Review"),
        ("UNDER_REVIEW", "Under Desk Review"),
        ("APPROVED", "Approved"),
        ("COMPLETED", "Issued / Completed"),
        ("REJECTED", "Rejected"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    request_code = models.CharField(max_length=24, unique=True)
    requester = models.ForeignKey(CampusUser, on_delete=models.CASCADE, related_name="service_requests")
    service_type = models.CharField(max_length=28, choices=TYPE_CHOICES, default="OFFICIAL_TRANSCRIPT")
    subject = models.CharField(max_length=140)
    details = models.TextField()
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default="PENDING")
    admin_remarks = models.CharField(max_length=220, blank=True, default="")
    reviewed_by = models.ForeignKey(CampusUser, on_delete=models.SET_NULL, null=True, blank=True, related_name="reviewed_requests")
    created_at = models.DateTimeField(default=timezone.now)
    updated_at = models.DateTimeField(default=timezone.now)

    class Meta:
        db_table = "campus_service_requests"
        ordering = ["-created_at"]


class CourseMaterial(models.Model):
    TYPE_CHOICES = [
        ("LECTURE_SLIDE", "Lecture Slide / Note"),
        ("ASSIGNMENT", "Assignment / Homework"),
        ("TASK", "Class Task / Quiz"),
        ("LAB_MANUAL", "Lab Manual / Code"),
        ("SYLLABUS", "Course Syllabus / Outline"),
        ("ANNOUNCEMENT", "Course Update / Notice"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    section = models.ForeignKey(CourseSection, on_delete=models.CASCADE, related_name="materials")
    uploaded_by = models.ForeignKey(CampusUser, on_delete=models.CASCADE, related_name="uploaded_materials")
    title = models.CharField(max_length=160)
    material_type = models.CharField(max_length=24, choices=TYPE_CHOICES, default="LECTURE_SLIDE")
    description = models.TextField(blank=True, default="")
    attachment_url = models.CharField(max_length=255, blank=True, default="")
    attachment_name = models.CharField(max_length=160, blank=True, default="")
    external_link = models.CharField(max_length=255, blank=True, default="")
    due_date = models.DateField(null=True, blank=True)
    created_at = models.DateTimeField(default=timezone.now)

    class Meta:
        db_table = "campus_course_materials"
        ordering = ["-created_at"]


class AssignmentSubmission(models.Model):
    STATUS_CHOICES = [
        ("SUBMITTED", "Submitted"),
        ("REVIEWED", "Reviewed by Faculty"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    material = models.ForeignKey(CourseMaterial, on_delete=models.CASCADE, related_name="submissions")
    student = models.ForeignKey(CampusUser, on_delete=models.CASCADE, related_name="assignment_submissions")
    submission_text = models.TextField(blank=True, default="")
    attachment_url = models.CharField(max_length=255, blank=True, default="")
    attachment_name = models.CharField(max_length=160, blank=True, default="")
    status = models.CharField(max_length=24, choices=STATUS_CHOICES, default="SUBMITTED")
    faculty_feedback = models.CharField(max_length=255, blank=True, default="")
    submitted_at = models.DateTimeField(default=timezone.now)

    class Meta:
        db_table = "campus_assignment_submissions"
        unique_together = ("material", "student")
        ordering = ["-submitted_at"]


class PasswordResetRequest(models.Model):
    STATUS_CHOICES = [
        ("PENDING_ADMIN", "Pending Central Administration"),
        ("APPROVED_CODE", "6-Digit Code Issued"),
        ("COMPLETED", "Password Reset Completed"),
        ("REJECTED", "Rejected / Locked"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    request_code = models.CharField(max_length=24, unique=True)
    user = models.ForeignKey(CampusUser, on_delete=models.CASCADE, related_name="reset_requests")
    otp_hash = models.CharField(max_length=128, blank=True, default="")
    reason_note = models.CharField(max_length=200, blank=True, default="")
    status = models.CharField(max_length=24, choices=STATUS_CHOICES, default="PENDING_ADMIN")
    failed_attempts = models.IntegerField(default=0)
    approved_by = models.ForeignKey(CampusUser, on_delete=models.SET_NULL, null=True, blank=True, related_name="approved_resets")
    expires_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(default=timezone.now)

    class Meta:
        db_table = "campus_password_resets"
        ordering = ["-created_at"]
