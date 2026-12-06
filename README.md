# Independent University, Bangladesh — SDCMMS Web Application

Full-stack University Management & Monitoring ERP for the **Smart Digital Campus Management and Monitoring System (SDCMMS)** using separate `frontend/`, `backend/`, and `database/` folders connected to **XAMPP MySQL (MariaDB)**.

---

## Folder Structure

```text
SDCMMS_Website/
├── frontend/          # React.js + Vite SPA UI (with official IUB logo & branding)
├── backend/           # Python Django + Django REST Framework API (XAMPP MySQL)
├── database/          # XAMPP MySQL setup & dump scripts
├── start_backend.bat  # One-click backend launcher
└── start_frontend.bat # One-click frontend launcher
```

---

## Core University Modules Included

- **Central University Administration Hub (`ADMIN`):** Full governance over user provisioning, roles, account suspension/activation, password resets, academic departments, classrooms/labs, course section creation & faculty assignment, enrollment/drop control, emergency grade unlock overrides, CGPA recalculation, and institutional audit compliance.
- **University Finance & Treasury (`ADMIN` / `FINANCE_OFFICER` / `STUDENT`):** Student semester tuition batch billing, custom fee invoices, online payment tracking, scholarship/waiver grants, financial clearance tracking, faculty/staff payroll vouchers, and departmental expenditure approvals.
- **Campus Services & Registrar Desk:** Unified university workflow for official transcripts, bonafide certificates, ID cards, course add/drop petitions, fee waiver petitions, shuttle/transport passes, hostel allocation, faculty leave, and IT support.
- **Examination Control & Two-Tier Grade Governance:** Published exam timetables, automated exam admit card eligibility verification (attendance + finance clearance), continuous/final marks entry, two-tier Controller locks, and automatic credit-weighted CGPA computation.
- **Smart Attendance, Conflict-Free Room Booking, Maintenance SLA & Library Inventory, Notices & Immutable SHA-256 Audit Ledger.**

---

## How to Run (Step-by-Step)

1. **Start XAMPP MySQL:**
   - Open **XAMPP Control Panel** (`C:\xampp\xampp-control.exe`) and click **Start** on **MySQL** (port `3306`).

2. **Start Backend (Django REST API):**
   - Double-click `start_backend.bat` (or run inside `backend/`: `python manage.py runserver 127.0.0.1:8000`).

3. **Start Frontend (React.js + Vite):**
   - Double-click `start_frontend.bat` (or run inside `frontend/`: `npm run dev`).
   - Open your browser to **`http://localhost:5173`**.

---

## Accessing the Portal

- **New Users (Student / Faculty / Exam Office / Finance Office / Facility Staff):** Click **Register here** on the login page to create a real institutional account stored in XAMPP MySQL (`sdcmms_db`).
- **Central Administration Account (Total Governance):** `admin@iub.edu.bd` (initial password: `iub@2026`).
- **Additional Departmental Office Accounts (initial password: `iub@2026`):** `finance@iub.edu.bd`, `exam@iub.edu.bd`, `faculty@iub.edu.bd`, `facilities@iub.edu.bd`.
