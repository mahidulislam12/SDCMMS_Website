import datetime
from decimal import Decimal
from django.core.management.base import BaseCommand
from django.utils import timezone

from campus.auth_utils import hash_password, log_audit
from campus.models import (
    BudgetExpense,
    CampusNotice,
    CampusUser,
    Classroom,
    CourseMaterial,
    CourseSection,
    Department,
    ExamSchedule,
    LibraryResource,
    MaintenanceTicket,
)


class Command(BaseCommand):
    help = "Seeds XAMPP MySQL sdcmms_db with complete institutional university baseline data (zero personal student names)."

    def handle(self, *args, **options):
        if CampusUser.objects.exists():
            self.stdout.write(self.style.WARNING("SDCMMS database already seeded. Skipping."))
            return

        pw = hash_password("iub@2026")
        today = timezone.localdate()

        # 1. Academic & Administrative Departments
        dept_cse = Department.objects.create(
            code="CSE",
            name="Computer Science & Engineering",
            faculty_school="School of Engineering, Technology & Sciences",
            head_title="Head of Department, CSE",
            annual_budget=Decimal("4500000.00"),
            tuition_per_credit=Decimal("6500.00"),
            building_wing="DMK Academic Wing",
        )
        dept_eee = Department.objects.create(
            code="EEE",
            name="Electrical & Electronic Engineering",
            faculty_school="School of Engineering, Technology & Sciences",
            head_title="Head of Department, EEE",
            annual_budget=Decimal("3800000.00"),
            tuition_per_credit=Decimal("6500.00"),
            building_wing="Engineering Wing",
        )
        Department.objects.create(
            code="BBA",
            name="School of Business & Entrepreneurship",
            faculty_school="School of Business & Entrepreneurship",
            head_title="Dean, SBE",
            annual_budget=Decimal("4200000.00"),
            tuition_per_credit=Decimal("6000.00"),
            building_wing="BC Academic Block",
        )
        dept_cits = Department.objects.create(
            code="CITS",
            name="Central Information & Technology Services",
            faculty_school="Central University Administration",
            head_title="Director of IT & Campus Governance",
            annual_budget=Decimal("3200000.00"),
            tuition_per_credit=Decimal("0.00"),
            building_wing="Administrative Block",
        )

        # 2. Core University Officers (Zero personal student accounts seeded)
        admin = CampusUser.objects.create(
            full_name="University Central Administration",
            official_email="admin@iub.edu.bd",
            password_hash=pw,
            role="ADMIN",
            institutional_id="ADM-001",
            department="CITS",
            designation="Vice-Chancellor & Central Registrar Desk",
            office_room="AB-102",
        )
        fac = CampusUser.objects.create(
            full_name="CSE Department Faculty",
            official_email="faculty@iub.edu.bd",
            password_hash=pw,
            role="FACULTY",
            institutional_id="FAC-101",
            department="CSE",
            designation="Course Instructor, CSE",
            office_room="DMK-504",
        )
        exam_officer = CampusUser.objects.create(
            full_name="Examination Control Office",
            official_email="exam@iub.edu.bd",
            password_hash=pw,
            role="EXAM_OFFICE",
            institutional_id="EXM-301",
            department="Examination Office",
            designation="Controller of Examinations Desk",
            office_room="AB-210",
        )
        finance_officer = CampusUser.objects.create(
            full_name="Treasurer & Finance Office",
            official_email="finance@iub.edu.bd",
            password_hash=pw,
            role="FINANCE_OFFICER",
            institutional_id="FIN-201",
            department="Finance & Accounts",
            designation="University Treasurer & Bursar Desk",
            office_room="AB-108",
        )
        facil_staff = CampusUser.objects.create(
            full_name="Facility & Library Staff",
            official_email="facilities@iub.edu.bd",
            password_hash=pw,
            role="FACILITY_STAFF",
            institutional_id="FACIL-401",
            department="Facilities & Library",
            designation="Facility, Library & Support Coordinator",
            office_room="GND-104",
        )

        # 3. Classrooms & Labs
        r402 = Classroom.objects.create(
            room_number="DMK-402", building="Academic Block DMK", floor="4th Floor",
            seat_capacity=50, is_lab_facility=False, has_projector=True, has_ac=True, qr_code_tag="QR-DMK-402",
        )
        r501 = Classroom.objects.create(
            room_number="BC-501", building="Academic Block BC", floor="5th Floor",
            seat_capacity=40, is_lab_facility=True, has_projector=True, has_ac=True, qr_code_tag="QR-BC-501",
        )
        r305 = Classroom.objects.create(
            room_number="DMK-305", building="Academic Block DMK", floor="3rd Floor",
            seat_capacity=65, is_lab_facility=False, has_projector=True, has_ac=True, qr_code_tag="QR-DMK-305",
        )
        r204 = Classroom.objects.create(
            room_number="LAB-204", building="Engineering Wing", floor="2nd Floor",
            seat_capacity=45, is_lab_facility=True, has_projector=True, has_ac=True, qr_code_tag="QR-LAB-204",
        )

        # 4. Active University Course Sections
        sec1 = CourseSection.objects.create(
            course_code="CSE307", course_title="System Analysis & Design",
            department="CSE", credits=Decimal("3.0"),
            section_number=7, semester="Current Term", capacity=45,
            schedule_slot="ST 09:40 - 11:10", faculty=fac, classroom=r402,
        )
        sec2 = CourseSection.objects.create(
            course_code="CSE303", course_title="Database Management Systems",
            department="CSE", credits=Decimal("3.0"),
            section_number=2, semester="Current Term", capacity=40,
            schedule_slot="MW 11:20 - 12:50", faculty=fac, classroom=r501,
        )
        CourseSection.objects.create(
            course_code="EEE211", course_title="Digital Logic & Embedded Instrumentation",
            department="EEE", credits=Decimal("3.0"),
            section_number=1, semester="Current Term", capacity=45,
            schedule_slot="ST 01:00 - 02:30", faculty=fac, classroom=r204,
        )

        # 5. Examination Schedules
        ExamSchedule.objects.create(
            section=sec1, classroom=r305, exam_type="MIDTERM",
            exam_date=today + datetime.timedelta(days=14), time_slot="10:00 AM - 12:00 PM",
            published_by=exam_officer,
        )
        ExamSchedule.objects.create(
            section=sec2, classroom=r501, exam_type="FINAL",
            exam_date=today + datetime.timedelta(days=35), time_slot="02:00 PM - 04:00 PM",
            published_by=exam_officer,
        )

        # 6. Initial Faculty Course Syllabi & Guides
        CourseMaterial.objects.create(
            section=sec1,
            uploaded_by=fac,
            title="CSE307 Course Outline & SDLC Project Rubrics",
            material_type="SYLLABUS",
            description="Complete semester syllabus, evaluation breakdown (60% continuous + 40% final), and DFD/UML submission guidelines.",
        )
        CourseMaterial.objects.create(
            section=sec2,
            uploaded_by=fac,
            title="CSE303 SQL & MariaDB Lab Environment Guide",
            material_type="LAB_MANUAL",
            description="Relational schema normalization worksheet and XAMPP MariaDB lab setup instructions.",
        )

        # 7. Infrastructure Maintenance & Library Assets
        MaintenanceTicket.objects.create(
            ticket_code="TKT-4021", reporter=fac, classroom=r402,
            location_label="Academic Block DMK - DMK-402", category="AUDIO_VISUAL",
            description="Ceiling projector HDMI port requires inspection.",
            assigned_staff=facil_staff, status="IN_PROGRESS",
            sla_deadline=timezone.now() + datetime.timedelta(hours=4),
        )

        LibraryResource.objects.create(
            asset_code="LIB-SAD-01", title="Systems Analysis and Design",
            author_or_brand="Kendall & Kendall", category="BOOK",
            total_copies=8, available_copies=8, shelf_location="CS Section - Rack A3",
        )
        LibraryResource.objects.create(
            asset_code="LIB-DB-02", title="Database System Concepts",
            author_or_brand="Silberschatz", category="BOOK",
            total_copies=6, available_copies=6, shelf_location="CS Section - Rack A4",
        )
        LibraryResource.objects.create(
            asset_code="KIT-NET-05", title="Network Switching & Diagnostic Kit",
            author_or_brand="Engineering Lab Store", category="LAB_KIT",
            total_copies=4, available_copies=4, shelf_location="Engineering Desk - Shelf L2",
        )

        # 7. Clean Baseline Departmental Finance & Operational Vouchers (zero student personal names)
        BudgetExpense.objects.create(
            voucher_no=f"VCH-{today.year}-1001",
            department=dept_cse,
            expense_type="LAB_EQUIPMENT",
            payee_or_vendor="IUB Academic Computing Procurement",
            amount=Decimal("185000.00"),
            fiscal_period="Current Fiscal Term",
            description="Workstation upgrades and SMART classroom lectern maintenance for BC-501 & DMK-402.",
            status="DISBURSED",
            requested_by=fac,
            approved_by=admin,
        )
        BudgetExpense.objects.create(
            voucher_no=f"VCH-{today.year}-1002",
            department=dept_eee,
            expense_type="LAB_EQUIPMENT",
            payee_or_vendor="Engineering Instrumentation Supply",
            amount=Decimal("92000.00"),
            fiscal_period="Current Fiscal Term",
            description="Oscilloscope & microcontroller kit replenishment for LAB-204.",
            status="PENDING",
            requested_by=facil_staff,
        )
        BudgetExpense.objects.create(
            voucher_no=f"VCH-{today.year}-1003",
            department=dept_cits,
            expense_type="UTILITIES",
            payee_or_vendor="Campus Facilities & Server Operations",
            amount=Decimal("120000.00"),
            fiscal_period="Current Fiscal Term",
            description="Monthly campus network backbone and server operations allocation.",
            status="APPROVED",
            requested_by=finance_officer,
            approved_by=admin,
        )

        # 8. Welcome Notice
        CampusNotice.objects.create(
            author=admin,
            title="Independent University, Bangladesh — Central SDCMMS Portal Active",
            content="Welcome to the unified Smart Digital Campus Management and Monitoring System. Central Administration, Finance & Accounts, Examination Control, Academic Departments, Library & Maintenance, and Campus Service Desks are active.",
            target_audience="ALL", is_emergency=False,
        )

        log_audit(admin, "SYSTEM_INIT", "SDCMMS_DB", "Initialized Independent University, Bangladesh Full University Governance Database.")
        self.stdout.write(self.style.SUCCESS("SDCMMS XAMPP MySQL database seeded cleanly with full university modules (zero personal student names)!"))
