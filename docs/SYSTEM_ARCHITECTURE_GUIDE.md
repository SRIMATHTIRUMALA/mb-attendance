# 🚀 MB Solar Hub — Complete Architecture, Code Guide & Engineering Skills

> **MB Solar Hub** is India's #1 Solar Aggregator Platform's internal operations and attendance management system.  
> Built with **FastAPI (Python)**, **React (Vite + Tailwind CSS)**, and **Supabase (PostgreSQL)**.

---

## 🌟 1. The Big Picture (How Everything Connects)

Think of MB Solar Hub like a high-end restaurant:
1. **The Customer & Dining Area (Frontend — React):** Where employees and Sir sit. Clean tables, easy buttons, live timers, and instant feedback.
2. **The Head Waiter & Kitchen Order System (Backend — FastAPI):** Takes orders, checks the clock (strictly Indian Standard Time `Asia/Kolkata`), verifies rules (Did they arrive after 9:00 AM? Is leave approved?), and prepares responses.
3. **The Kitchen Pantry & Vault (Database — Supabase PostgreSQL):** Where all profiles, daily punches, leaves, and Saturday work sheets are stored permanently.

```mermaid
flowchart TD
    subgraph Client["💻 Client Browser (Port 5173)"]
        UI_Emp["👤 Employee: Punch & Daily Tasks"]
        UI_Admin["👔 Sir: Executive Admin Portal"]
    end

    subgraph API["⚡ FastAPI Backend Engine (Port 8000)"]
        Router["FastAPI APIRouter"]
        AuthModule["🔐 Auth & JWT Tokens (/api/auth)"]
        AttendanceModule["⏰ 9:00 AM IST Rule Engine (/api/attendance)"]
        RequestsModule["📝 Leaves & Corrections (/api/requests)"]
        ExcelService["📊 OpenPyXL Excel Generator (/api/reports)"]
    end

    subgraph DB["🗄️ Supabase Cloud (Port 5432)"]
        ProfilesTable[("profiles: Employee IDs & Roles")]
        AttendanceTable[("attendance_records: Check-in & Late Delay")]
        RequestsTable[("requests: Leaves & Permissions")]
        TasksTable[("daily_tasks: Hourly Work Entries")]
    end

    UI_Emp -->|Axios REST| Router
    UI_Admin -->|Axios REST| Router
    Router --> AuthModule
    Router --> AttendanceModule
    Router --> RequestsModule
    Router --> ExcelService

    AuthModule --> ProfilesTable
    AttendanceModule --> AttendanceTable
    RequestsModule --> RequestsTable
    ExcelService --> TasksTable
    ExcelService --> AttendanceTable
```

---

## ⏱️ 2. The Attendance Punch Lifecycle (Step-by-Step)

```mermaid
sequenceDiagram
    autonumber
    actor Employee as 🧑‍💻 Employee (Rajesh)
    participant UI as 🖥️ React Frontend
    participant Server as ⚡ FastAPI Backend
    participant DB as 🗄️ Supabase Postgres
    actor Admin as 👔 Sir (Management)

    Employee->>UI: Clicks "Check In" at 09:12 AM
    UI->>Server: POST /api/attendance/check-in
    Note over Server: Check 1: Already punched today?<br/>Check 2: Timezone = Asia/Kolkata<br/>Check 3: Is it after 09:00 AM?
    Server->>Server: Calculate: 09:12 - 09:00 = 12 mins late!
    Server->>DB: INSERT attendance_records (status="late", late_minutes=12)
    DB-->>Server: Saved successfully
    Server-->>UI: { status: "late", late_minutes: 12, time: "09:12 am" }
    UI-->>Employee: Shows Amber "Late (12m)" badge

    Admin->>UI: Opens Admin Dashboard
    UI->>Server: GET /api/attendance/live-summary
    Server->>DB: Fetch today's roster
    DB-->>Server: 1 Present, 1 Late, 1 On Leave
    Server-->>UI: Live Dashboard Data
    UI-->>Admin: Displays Live Office Presence Roster
```

---

## 📁 3. Code Directory & File Responsibilities

### 🎨 Frontend (`frontend/src/`)
* **`pages/admin/AdminDashboard.jsx`**:
  * Executive control center for Sir.
  * 5 KPI cards with live percentage bars (Present Today, Late Arrivals, On Leave / Off, Not Checked In, Pending Approvals).
  * **Today's Live Office Presence Roster**: Searchable table showing every staff member's live punch time, punctuality badge, and quick action.
* **`pages/admin/AttendanceReview.jsx`**:
  * Date-by-date attendance log with a single-day calendar navigator (`< Prev Day | Today | Next Day >`).
  * Filter tabs: `All`, `Present`, `Late`, `Leaves`, `Half Day`.
  * Status chips, initials avatar badges, and row-level delete.
* **`pages/admin/WeeklySheetsReview.jsx`**:
  * Authentic Google Sheets grid view of all 6 hourly task slots (10 AM to 6 PM) for any employee across the week.
  * Direct 1-click **Download Saturday Excel Report**.
* **`pages/admin/EmployeeManagement.jsx`**:
  * Staff directory. Create, edit, activate/deactivate employees, configure designations and flexible weekly offs.
* **`pages/Profile.jsx`**:
  * Official employee credential card (ID, role, designation, email, joining date).
  * Secure **Change Password** modal with show/hide password toggles, length validation, and confirmation check.
* **`pages/Dashboard.jsx`**:
  * Employee daily punch dashboard (Check In, Check Out, Lunch Break, hourly task entries).
* **`pages/Requests.jsx`**:
  * Leave application (Sick, Casual, Emergency) and 1–2 hour permission requests.

---

### ⚙️ Backend (`backend/app/`)
* **`api/attendance.py`**:
  * Validates check-in time against the official 9:00 AM IST start.
  * Auto-calculates `late_minutes` using `max(0, (now - 9:00am).seconds // 60)`.
  * Enforces the check-in window (8:45 AM to 10:00 AM IST) and checkout window (after 6:00 PM IST).
* **`api/requests.py`**:
  * Handles Leave applications and management approvals.
  * **Golden Rule:** When Sir approves a leave, it automatically writes/overwrites `AttendanceRecord(status="on_leave", check_in_time=None, late_minutes=0)`.
* **`services/report_service.py`**:
  * Generates professional `.xlsx` files using `openpyxl`.
  * Renders soft purple banners for **`APPROVED LEAVE`** and soft gray for **`WEEK OFF`**.
  * Auto-adjusts column widths so text is never truncated.
* **`api/auth.py`**:
  * Secure bcrypt password hashing and JWT token issuance.
  * Endpoint `POST /api/auth/change-password` for user self-service password updates.

---

## 🕵️ 4. The 4 Legendary Bugs We Solved (Interview Gold!)

### 1️⃣ The "02:30 PM Time-Traveler" Bug
* **Symptom:** User requested a punch correction for `09:00 AM`, but the review table displayed `02:30 PM` with "On Time"!
* **Root Cause:** A naive ISO string without an explicit timezone was parsed as UTC (London time). In India (`+05:30`), `09:00 UTC` equals `02:30 PM IST`!
* **The Fix:** Explicitly bind datetimes to `ZoneInfo("Asia/Kolkata")`:
  ```python
  from zoneinfo import ZoneInfo
  IST = ZoneInfo("Asia/Kolkata")
  localized_time = requested_time.replace(tzinfo=IST)
  ```

### 2️⃣ The 8-Second Dashboard Slowdown (N+1 Query Problem)
* **Symptom:** As employee records grew, loading the admin dashboard took 7–8 seconds.
* **Root Cause:** The code ran database queries inside a `for` loop. For 10 employees, it fired 40 separate round-trip queries over the network!
* **The Fix:** Replaced the loop with 1 single SQL `IN` query:
  ```python
  # Fetch all today's records for all employees in 1 shot:
  records = db.query(AttendanceRecord).filter(
      AttendanceRecord.employee_id.in_(all_staff_ids),
      AttendanceRecord.date == today_ist
  ).all()
  ```
  *Result: Latency dropped from 8,000ms to 120ms (over 60x faster!).*

### 3️⃣ The Windows Defender Smart App Control DLL Block
* **Symptom:** Starting uvicorn threw `ImportError: DLL load failed while importing _psycopg: An Application Control policy has blocked this file`.
* **Root Cause:** Windows Smart App Control blocks locally compiled C-extensions on secondary drive letters (`D:\`).
* **The Fix:** Configured `.venv/pyvenv.cfg` with `include-system-site-packages = true` and linked `.venv` to use the Microsoft-signed `psycopg2` package from the Windows Store Python installation.

### 4️⃣ The "Ghost Check-in" on Approved Leaves
* **Symptom:** An employee who had a test punch earlier took leave, but the review table displayed `on_leave | 03:59 pm | 419m late delay`!
* **The Fix:** When approving leave, reset punch timestamps:
  ```python
  rec.status = "on_leave"
  rec.check_in_time = None
  rec.check_out_time = None
  rec.late_minutes = 0
  ```

---

## 💡 5. Senior Engineering Skills You Can Explain in Any Interview

1. **Timezone Discipline:** In enterprise apps, never rely on system clock or naive datetimes. Store in UTC or explicit offsets (`+05:30`), and enforce consistent localization.
2. **Bulk Database Operations:** Understand the $N+1$ query problem and use SQL `IN (...)` or `JOIN` to keep dashboard queries at $O(1)$ round-trips.
3. **OpenPyXL In-Memory Streaming:** Never save temporary files to disk when generating downloads. Use `io.BytesIO()` to stream Excel spreadsheets directly to the client's HTTP response.
4. **Defensive UI Design:** Truncate IDs gracefully with `whitespace-nowrap`, provide fallback loading states, and use pill badges with high contrast for readability.
5. **State Synchronization:** Keep admin overview KPI counters dynamically synchronized with backend filters so numbers match records 100%.

---

## 🏃 6. How to Run & Test

```powershell
# 1. Start Backend (Port 8000)
cd d:\mb_attendance
$env:PYTHONPATH="backend"
.\.venv\Scripts\python.exe -m uvicorn app.main:app --app-dir backend --reload --port 8000

# 2. Start Frontend (Port 5173)
cd d:\mb_attendance\frontend
npm run dev

# 3. Run Automated Attendance Rule Tests (17 tests)
cd d:\mb_attendance
.\.venv\Scripts\python.exe -m pytest backend/tests/test_attendance_rules.py
```
