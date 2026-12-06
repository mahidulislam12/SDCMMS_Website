from django.urls import path
from . import admin_views, course_views, finance_views, recovery_views, service_views, views

urlpatterns = [
    path("health/", views.health_check, name="health"),
    path("auth/login/", views.auth_login, name="auth_login"),
    path("auth/register/", views.auth_register, name="auth_register"),
    path("auth/me/", views.auth_me, name="auth_me"),
    path("auth/security/", recovery_views.account_security_update, name="account_security"),
    path("auth/forgot-password/lookup/", recovery_views.forgot_password_lookup, name="fp_lookup"),
    path("auth/forgot-password/verify-question/", recovery_views.forgot_password_verify_question, name="fp_verify_question"),
    path("auth/forgot-password/request-admin/", recovery_views.forgot_password_request_admin, name="fp_request_admin"),
    path("auth/forgot-password/redeem-code/", recovery_views.forgot_password_redeem_code, name="fp_redeem_code"),
    path("users/", views.list_users, name="list_users"),
    path("enrollments/", views.enroll_student, name="enroll_student"),
    path("dashboard/", views.dashboard_overview, name="dashboard"),
    path("sections/", views.list_sections, name="sections"),

    # Connected Courses Catalog, Self-Enrollment, Rosters & Course Materials
    path("courses/catalog/", course_views.course_catalog, name="course_catalog"),
    path("courses/offer/", course_views.offer_course_section, name="offer_course_section"),
    path("courses/<uuid:section_id>/enroll/", course_views.self_enroll_course, name="self_enroll_course"),
    path("courses/<uuid:section_id>/drop/", course_views.self_drop_course, name="self_drop_course"),
    path("courses/<uuid:section_id>/roster/", course_views.section_roster, name="section_roster"),
    path("materials/", course_views.materials_view, name="materials"),
    path("materials/<uuid:material_id>/", course_views.material_detail, name="material_detail"),
    path("materials/<uuid:material_id>/submit/", course_views.submit_assignment, name="submit_assignment"),
    path("materials/submissions/<uuid:sub_id>/review/", course_views.review_submission, name="review_submission"),

    # Central Administration & Governance Control Center
    path("admin/overview/", admin_views.admin_overview, name="admin_overview"),
    path("admin/users/", admin_views.admin_users_manage, name="admin_users"),
    path("admin/users/<uuid:user_id>/", admin_views.admin_user_detail, name="admin_user_detail"),
    path("admin/departments/", admin_views.admin_departments_view, name="admin_departments"),
    path("admin/classrooms/", admin_views.admin_classrooms_view, name="admin_classrooms"),
    path("admin/sections/", admin_views.admin_sections_view, name="admin_sections"),
    path("admin/sections/<uuid:section_id>/", admin_views.admin_section_detail, name="admin_section_detail"),
    path("admin/unenroll/", admin_views.admin_unenroll_student, name="admin_unenroll"),
    path("admin/recalculate-cgpa/", admin_views.recalculate_cgpas, name="recalculate_cgpa"),
    path("admin/password-resets/", recovery_views.admin_password_resets_list, name="admin_password_resets"),
    path("admin/password-resets/<uuid:req_id>/", recovery_views.admin_password_reset_action, name="admin_password_reset_action"),

    # Finance, Tuition Billing, Payroll & Budgets
    path("finance/overview/", finance_views.finance_overview, name="finance_overview"),
    path("finance/invoices/", finance_views.invoices_view, name="finance_invoices"),
    path("finance/invoices/<uuid:invoice_id>/", finance_views.invoice_action, name="finance_invoice_action"),
    path("finance/expenses/", finance_views.expenses_view, name="finance_expenses"),
    path("finance/expenses/<uuid:expense_id>/", finance_views.expense_action, name="finance_expense_action"),

    # Campus Services, Registrar, ID Card, Transcript, Transport & Hostel Desk
    path("services/", service_views.service_requests_view, name="campus_services"),
    path("services/<uuid:req_id>/action/", service_views.service_request_action, name="campus_service_action"),

    # Smart Attendance
    path("attendance/sessions/", views.list_attendance_sessions, name="attendance_sessions"),
    path("attendance/sessions/start/", views.start_attendance_session, name="start_attendance"),
    path("attendance/checkin/", views.student_checkin, name="student_checkin"),
    path("attendance/sessions/<uuid:session_id>/lock/", views.lock_attendance_session, name="lock_attendance"),
    path("attendance/records/<uuid:record_id>/override/", views.override_attendance_record, name="override_attendance"),

    # Room & Lab Booking
    path("classrooms/", views.list_classrooms, name="classrooms"),
    path("bookings/", views.list_bookings, name="bookings"),
    path("bookings/create/", views.create_booking, name="create_booking"),
    path("bookings/<uuid:booking_id>/", views.cancel_booking, name="cancel_booking"),

    # Exams & Two-Tier Grade Governance
    path("exams/", views.exams_view, name="exams"),
    path("grades/", views.grades_view, name="grades"),
    path("grades/lock/", views.lock_section_grades, name="lock_grades"),
    path("grades/unlock/", admin_views.unlock_section_grades, name="unlock_grades"),

    # Maintenance & Library
    path("tickets/", views.tickets_view, name="tickets"),
    path("tickets/<uuid:ticket_id>/proof/", views.submit_ticket_proof, name="ticket_proof"),
    path("tickets/<uuid:ticket_id>/confirm/", views.confirm_ticket_closure, name="ticket_confirm"),
    path("library/", views.library_view, name="library"),

    # Notices & Immutable Audit Ledger
    path("notices/", views.notices_view, name="notices"),
    path("audit-logs/", views.audit_logs_view, name="audit_logs"),
]