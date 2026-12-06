import datetime
import random
from decimal import Decimal

from django.db import transaction
from django.db.models import Sum
from django.utils import timezone
from rest_framework.decorators import api_view
from rest_framework.response import Response

from .auth_utils import log_audit, require_auth
from .helpers import get_student_financial_summary, issue_semester_tuition_invoice
from .models import BudgetExpense, CampusUser, Department, FeeInvoice


def _gen_code(prefix: str, model_cls, field_name: str):
    yr = timezone.localdate().year
    for _ in range(12):
        code = f"{prefix}-{yr}-{random.randint(1000, 9999)}"
        if not model_cls.objects.filter(**{field_name: code}).exists():
            return code
    return f"{prefix}-{yr}-{random.randint(10000, 99999)}"


def _serialize_invoice(inv: FeeInvoice):
    net_payable = max(Decimal("0.00"), inv.gross_amount - inv.waiver_amount)
    balance_due = max(Decimal("0.00"), net_payable - inv.paid_amount)
    return {
        "id": str(inv.id),
        "invoice_no": inv.invoice_no,
        "student_id": str(inv.student.id),
        "student_code": inv.student.institutional_id,
        "student_name": inv.student.full_name,
        "department": inv.student.department,
        "semester": inv.semester,
        "category": inv.category,
        "description": inv.description,
        "gross_amount": float(inv.gross_amount),
        "waiver_amount": float(inv.waiver_amount),
        "paid_amount": float(inv.paid_amount),
        "balance_due": float(balance_due),
        "status": inv.status,
        "due_date": str(inv.due_date),
        "payment_reference": inv.payment_reference,
        "paid_at": inv.paid_at.isoformat() if inv.paid_at else None,
        "created_at": inv.created_at.isoformat(),
    }


def _serialize_expense(exp: BudgetExpense):
    return {
        "id": str(exp.id),
        "voucher_no": exp.voucher_no,
        "department_code": exp.department.code if exp.department else "CENTRAL",
        "department_name": exp.department.name if exp.department else "Central Administration",
        "expense_type": exp.expense_type,
        "payee_or_vendor": exp.payee_or_vendor,
        "recipient_id": exp.recipient_user.institutional_id if exp.recipient_user else "",
        "amount": float(exp.amount),
        "fiscal_period": exp.fiscal_period,
        "description": exp.description,
        "status": exp.status,
        "requested_by": exp.requested_by.full_name if exp.requested_by else "System",
        "approved_by": exp.approved_by.full_name if exp.approved_by else None,
        "created_at": exp.created_at.isoformat(),
    }


@api_view(["GET"])
@require_auth()
def finance_overview(request):
    """Role-aware university financial summary (Treasury for Admin/Finance, Fee Clearance for Student)."""
    user = request.campus_user
    if user.role in ("ADMIN", "FINANCE_OFFICER"):
        inv_agg = FeeInvoice.objects.aggregate(
            billed=Sum("gross_amount"),
            waived=Sum("waiver_amount"),
            paid=Sum("paid_amount"),
        )
        billed = float(inv_agg["billed"] or 0)
        waived = float(inv_agg["waived"] or 0)
        collected = float(inv_agg["paid"] or 0)
        receivable = max(0.0, round(billed - waived - collected, 2))

        disbursed = float(BudgetExpense.objects.filter(status="DISBURSED").aggregate(s=Sum("amount"))["s"] or 0)
        approved_pending = float(BudgetExpense.objects.filter(status__in=["PENDING", "APPROVED"]).aggregate(s=Sum("amount"))["s"] or 0)
        total_dept_budget = float(Department.objects.aggregate(s=Sum("annual_budget"))["s"] or 0)

        return Response({
            "scope": "TREASURY",
            "summary": {
                "total_billed": billed,
                "total_waived": waived,
                "total_collected": collected,
                "total_receivable": receivable,
                "disbursed_expenses": disbursed,
                "pending_commitments": approved_pending,
                "net_treasury_balance": round(collected - disbursed, 2),
                "total_annual_budget": total_dept_budget,
            },
        })

    if user.role == "STUDENT":
        return Response({"scope": "STUDENT", "summary": get_student_financial_summary(user)})

    own_disbursed = float(
        BudgetExpense.objects.filter(recipient_user=user, status="DISBURSED").aggregate(s=Sum("amount"))["s"] or 0
    )
    own_requests = BudgetExpense.objects.filter(requested_by=user).count()
    return Response({
        "scope": "STAFF_PAYROLL",
        "summary": {
            "disbursed_payroll": own_disbursed,
            "submitted_requisitions": own_requests,
        },
    })


@api_view(["GET", "POST"])
@require_auth()
def invoices_view(request):
    """List student fee invoices or issue single/batch tuition & fee invoices."""
    user = request.campus_user
    if request.method == "GET":
        if user.role in ("ADMIN", "FINANCE_OFFICER"):
            qs = FeeInvoice.objects.select_related("student").all()
        elif user.role == "STUDENT":
            qs = FeeInvoice.objects.select_related("student").filter(student=user)
        else:
            return Response({"invoices": []})
        return Response({"invoices": [_serialize_invoice(i) for i in qs]})

    if user.role not in ("ADMIN", "FINANCE_OFFICER"):
        return Response({"error": "Only Administration or Finance Office can issue student fee invoices."}, status=403)

    action = request.data.get("action", "CREATE")
    semester = (request.data.get("semester") or "Current Term").strip()
    if action == "BATCH_TUITION":
        students = CampusUser.objects.filter(role="STUDENT", is_active=True)
        issued = 0
        for stu in students:
            before = FeeInvoice.objects.filter(student=stu, semester=semester, category="TUITION").exists()
            if not before:
                issue_semester_tuition_invoice(stu, semester=semester, created_by=user)
                issued += 1
        log_audit(user, "BATCH_TUITION_BILLING", "FeeInvoice", f"Generated {issued} invoice(s) for {semester}")
        return Response({"issued_count": issued}, status=201)

    student_id = request.data.get("student_id")
    stu = CampusUser.objects.filter(id=student_id, role="STUDENT").first()
    if not stu:
        return Response({"error": "Target student account not found."}, status=404)

    amount = Decimal(str(request.data.get("gross_amount") or "0"))
    if amount <= 0:
        return Response({"error": "Invoice amount must be greater than 0."}, status=400)

    due_str = request.data.get("due_date")
    due_dt = datetime.date.fromisoformat(due_str) if due_str else (timezone.localdate() + datetime.timedelta(days=14))
    inv = FeeInvoice.objects.create(
        invoice_no=_gen_code("INV", FeeInvoice, "invoice_no"),
        student=stu,
        semester=semester,
        category=request.data.get("category") or "TUITION",
        description=(request.data.get("description") or "Institutional Semester Fee").strip(),
        gross_amount=amount,
        due_date=due_dt,
        created_by=user,
    )
    log_audit(user, "ISSUE_FEE_INVOICE", "FeeInvoice", f"{inv.invoice_no} -> {stu.institutional_id} (BDT {amount})")
    return Response({"invoice": _serialize_invoice(inv)}, status=201)


@api_view(["POST"])
@require_auth()
def invoice_action(request, invoice_id):
    """Record tuition payment (Student/Admin/Finance) or apply scholarship waiver (Admin/Finance)."""
    user = request.campus_user
    try:
        inv = FeeInvoice.objects.select_related("student").get(id=invoice_id)
    except FeeInvoice.DoesNotExist:
        return Response({"error": "Fee invoice not found."}, status=404)

    action = (request.data.get("action") or "PAY").upper()
    if action == "WAIVE":
        if user.role not in ("ADMIN", "FINANCE_OFFICER"):
            return Response({"error": "Only Administration or Finance Office can grant tuition waivers."}, status=403)
        waiver = Decimal(str(request.data.get("waiver_amount") or "0"))
        if waiver < 0 or waiver > inv.gross_amount:
            return Response({"error": "Waiver must be between 0 and gross invoice amount."}, status=400)
        inv.waiver_amount = waiver
        remaining = inv.gross_amount - inv.waiver_amount - inv.paid_amount
        if remaining <= Decimal("0.00"):
            inv.status = "WAIVED" if inv.paid_amount == 0 else "PAID"
            inv.paid_at = inv.paid_at or timezone.now()
        else:
            inv.status = "PARTIAL" if inv.paid_amount > 0 else "UNPAID"
        inv.save()
        log_audit(user, "APPLY_FEE_WAIVER", "FeeInvoice", f"{inv.invoice_no} waiver=BDT {waiver}")
        return Response({"invoice": _serialize_invoice(inv)})

    # Payment flow
    if user.role == "STUDENT" and inv.student_id != user.id:
        return Response({"error": "You can only pay your own fee invoices."}, status=403)
    if user.role not in ("STUDENT", "ADMIN", "FINANCE_OFFICER"):
        return Response({"error": "Not authorized to record student payments."}, status=403)

    net_due = max(Decimal("0.00"), inv.gross_amount - inv.waiver_amount - inv.paid_amount)
    if net_due <= Decimal("0.00"):
        return Response({"error": "Invoice is already settled."}, status=409)

    amt_raw = request.data.get("amount")
    pay_amt = Decimal(str(amt_raw)) if amt_raw is not None and str(amt_raw).strip() != "" else net_due
    if pay_amt <= 0:
        return Response({"error": "Payment amount must be positive."}, status=400)
    pay_amt = min(pay_amt, net_due)

    ref = (request.data.get("payment_reference") or "").strip() or f"TXN-IUB-{random.randint(100000, 999999)}"
    with transaction.atomic():
        inv.paid_amount += pay_amt
        inv.payment_reference = ref
        inv.paid_at = timezone.now()
        remaining = inv.gross_amount - inv.waiver_amount - inv.paid_amount
        inv.status = "PAID" if remaining <= Decimal("0.00") else "PARTIAL"
        inv.save()
        log_audit(user, "FEE_PAYMENT_RECORDED", "FeeInvoice", f"{inv.invoice_no} paid BDT {pay_amt} (ref={ref})")
    return Response({"invoice": _serialize_invoice(inv)})


@api_view(["GET", "POST"])
@require_auth(["ADMIN", "FINANCE_OFFICER", "FACULTY", "EXAM_OFFICE", "FACILITY_STAFF"])
def expenses_view(request):
    """View or submit university payroll vouchers and departmental operating requisitions."""
    user = request.campus_user
    if request.method == "GET":
        qs = BudgetExpense.objects.select_related("department", "recipient_user", "requested_by", "approved_by").all()
        if user.role not in ("ADMIN", "FINANCE_OFFICER"):
            qs = qs.filter(requested_by=user) | qs.filter(recipient_user=user)
            qs = qs.distinct()
        return Response({"expenses": [_serialize_expense(e) for e in qs]})

    amount = Decimal(str(request.data.get("amount") or "0"))
    payee = (request.data.get("payee_or_vendor") or "").strip()
    desc = (request.data.get("description") or "").strip()
    if amount <= 0 or not payee or not desc:
        return Response({"error": "Payee, description, and positive amount are required."}, status=400)

    dept = Department.objects.filter(id=request.data.get("department_id")).first() if request.data.get("department_id") else None
    recipient = CampusUser.objects.filter(id=request.data.get("recipient_user_id")).first() if request.data.get("recipient_user_id") else None
    exp_type = request.data.get("expense_type") or "MAINTENANCE_OPEX"

    auto_approve = bool(request.data.get("auto_approve")) and user.role in ("ADMIN", "FINANCE_OFFICER")
    exp = BudgetExpense.objects.create(
        voucher_no=_gen_code("VCH", BudgetExpense, "voucher_no"),
        department=dept,
        expense_type=exp_type,
        payee_or_vendor=payee,
        recipient_user=recipient,
        amount=amount,
        fiscal_period=(request.data.get("fiscal_period") or "Current Fiscal Term").strip(),
        description=desc,
        status="DISBURSED" if auto_approve else "PENDING",
        requested_by=user,
        approved_by=user if auto_approve else None,
    )
    log_audit(user, "SUBMIT_EXPENSE_VOUCHER", "BudgetExpense", f"{exp.voucher_no} {exp_type} BDT {amount} ({exp.status})")
    return Response({"expense": _serialize_expense(exp)}, status=201)


@api_view(["POST"])
@require_auth(["ADMIN", "FINANCE_OFFICER"])
def expense_action(request, expense_id):
    """Approve, disburse, or reject a university payroll or departmental expense voucher."""
    try:
        exp = BudgetExpense.objects.select_related("department", "recipient_user", "requested_by", "approved_by").get(id=expense_id)
    except BudgetExpense.DoesNotExist:
        return Response({"error": "Expense voucher not found."}, status=404)

    decision = (request.data.get("decision") or "APPROVE").upper()
    mapping = {
        "APPROVE": "APPROVED",
        "DISBURSE": "DISBURSED",
        "REJECT": "REJECTED",
    }
    if decision not in mapping:
        return Response({"error": "Invalid decision. Use APPROVE, DISBURSE, or REJECT."}, status=400)

    exp.status = mapping[decision]
    exp.approved_by = request.campus_user
    exp.save()
    log_audit(request.campus_user, f"EXPENSE_{exp.status}", "BudgetExpense", f"{exp.voucher_no} BDT {exp.amount}")
    return Response({"expense": _serialize_expense(exp)})
