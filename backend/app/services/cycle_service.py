from datetime import date, datetime, timedelta, time
from typing import List, Dict, Any, Optional, Tuple
from sqlalchemy.orm import Session
from decimal import Decimal
import io
import calendar
import openpyxl
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter

from app.models.profile import Profile
from app.models.attendance import AttendanceRecord
from app.models.request import LeaveRequest
from app.services.schedule_service import get_employee_weekly_off_day, get_now_ist

def get_cycle_bounds(staff_type: str, year: int, month: int) -> Tuple[date, date]:
    """
    Returns (start_date, end_date) for a salary cycle.
    - 'employee': 21st of previous month to 20th of current month (e.g. 21 Oct to 20 Nov)
    - 'intern': 15th of previous month to 14th of current month (e.g. 15 Oct to 14 Nov)
    """
    if month == 1:
        prev_year = year - 1
        prev_month = 12
    else:
        prev_year = year
        prev_month = month - 1

    if (staff_type or "").lower() == "intern":
        start_date = date(prev_year, prev_month, 15)
        end_date = date(year, month, 14)
    else: # Default employee
        start_date = date(prev_year, prev_month, 21)
        end_date = date(year, month, 20)

    return start_date, end_date

def get_active_cycle_for_today(staff_type: str, today: Optional[date] = None) -> Tuple[date, date]:
    """
    Determines the currently active cycle range based on today's date.
    - Employees: 21st of prev month to 20th of this month (or 21st of this month to 20th of next month)
    - Interns: 15th of prev month to 14th of this month (or 15th of this month to 14th of next month)
    """
    if not today:
        today = get_now_ist().date()

    is_intern = (staff_type or "").lower() == "intern"
    cut_day = 15 if is_intern else 21

    if today.day >= cut_day:
        # Current cycle ends next month
        if today.month == 12:
            next_year = today.year + 1
            next_month = 1
        else:
            next_year = today.year
            next_month = today.month + 1

        start_date = date(today.year, today.month, cut_day)
        end_day = 14 if is_intern else 20
        end_date = date(next_year, next_month, end_day)
    else:
        # Current cycle started last month and ends this month
        if today.month == 1:
            prev_year = today.year - 1
            prev_month = 12
        else:
            prev_year = today.year
            prev_month = today.month - 1

        start_date = date(prev_year, prev_month, cut_day)
        end_day = 14 if is_intern else 20
        end_date = date(today.year, today.month, end_day)

    return start_date, end_date

def calculate_employee_cycle_data(
    db: Session,
    employee: Profile,
    start_date: date,
    end_date: date
) -> Dict[str, Any]:
    """
    Calculates detailed attendance breakdown for an employee across a cycle.
    """
    today = get_now_ist().date()
    weekly_off_day = get_employee_weekly_off_day(db, employee.id, today)

    # Bulk fetch attendance records
    att_records = db.query(AttendanceRecord).filter(
        AttendanceRecord.employee_id == employee.id,
        AttendanceRecord.work_date >= start_date,
        AttendanceRecord.work_date <= end_date
    ).all()
    att_by_date = {r.work_date: r for r in att_records}

    # Fetch approved leaves
    approved_leaves = db.query(LeaveRequest).filter(
        LeaveRequest.employee_id == employee.id,
        LeaveRequest.status == "approved",
        LeaveRequest.start_date <= end_date,
        LeaveRequest.end_date >= start_date
    ).all()

    leave_dates = set()
    for l in approved_leaves:
        curr = max(l.start_date, start_date)
        while curr <= min(l.end_date, end_date):
            leave_dates.add(curr)
            curr += timedelta(days=1)

    daily_records = []
    present_count = 0
    late_count = 0
    late_minutes_total = 0
    leave_count = 0
    weekly_off_count = 0
    absent_count = 0

    curr_date = start_date
    while curr_date <= end_date:
        is_off = (curr_date.weekday() == weekly_off_day)
        is_leave = (curr_date in leave_dates)
        att = att_by_date.get(curr_date)
        is_future = (curr_date > today)

        status_label = "upcoming"
        check_in_str = None
        check_out_str = None
        late_mins = 0

        if is_future:
            status_label = "upcoming"
        elif att and att.status == "on_leave":
            status_label = "on_leave"
            leave_count += 1
        elif is_leave:
            status_label = "on_leave"
            leave_count += 1
        elif att and att.status in ["present", "late", "half_day"]:
            if att.status == "late":
                status_label = "late"
                late_count += 1
                present_count += 1
                late_mins = att.late_minutes or 0
                late_minutes_total += late_mins
            elif att.status == "half_day":
                status_label = "half_day"
                present_count += 1
            else:
                status_label = "present"
                present_count += 1

            if att.check_in_time:
                check_in_str = att.check_in_time.strftime("%I:%M %p")
            if att.check_out_time:
                check_out_str = att.check_out_time.strftime("%I:%M %p")
        elif is_off:
            status_label = "weekly_off"
            weekly_off_count += 1
        else:
            status_label = "absent"
            absent_count += 1

        daily_records.append({
            "date": curr_date.isoformat(),
            "day_name": curr_date.strftime("%a"),
            "formatted_date": curr_date.strftime("%d %b %Y"),
            "status": status_label,
            "check_in_time": check_in_str,
            "check_out_time": check_out_str,
            "late_minutes": late_mins,
            "is_weekly_off": is_off,
            "is_leave": is_leave
        })

        curr_date += timedelta(days=1)

    total_days = (end_date - start_date).days + 1

    return {
        "employee_id": employee.id,
        "employee_code": employee.employee_id,
        "full_name": employee.full_name,
        "designation": employee.designation,
        "role": employee.role,
        "employment_type": employee.employment_type or "employee",
        "cycle_start": start_date.isoformat(),
        "cycle_end": end_date.isoformat(),
        "total_days": total_days,
        "present_count": present_count,
        "late_count": late_count,
        "late_minutes_total": late_minutes_total,
        "leave_count": leave_count,
        "weekly_off_count": weekly_off_count,
        "absent_count": absent_count,
        "daily_records": daily_records
    }

def generate_cycle_attendance_excel(
    staff_data_list: List[Dict[str, Any]],
    cycle_title: str,
    start_date: date,
    end_date: date
) -> io.BytesIO:
    """
    Generates an authentic professional Excel workbook for Sir's cycle review.
    """
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Cycle Attendance Summary"

    # Styling definitions
    font_title = Font(name="Calibri", size=15, bold=True, color="FFFFFF")
    font_subtitle = Font(name="Calibri", size=10, bold=False, color="E2E8F0")
    font_header = Font(name="Calibri", size=10, bold=True, color="FFFFFF")
    font_data = Font(name="Calibri", size=10)
    font_bold = Font(name="Calibri", size=10, bold=True)

    fill_banner = PatternFill(start_color="0F172A", end_color="0F172A", fill_type="solid") # Dark Slate
    fill_header = PatternFill(start_color="1E293B", end_color="1E293B", fill_type="solid")
    fill_zebra = PatternFill(start_color="F8FAFC", end_color="F8FAFC", fill_type="solid")
    fill_green = PatternFill(start_color="DCFCE7", end_color="DCFCE7", fill_type="solid") # Present
    fill_amber = PatternFill(start_color="FEF3C7", end_color="FEF3C7", fill_type="solid") # Late
    fill_purple = PatternFill(start_color="F3E8FF", end_color="F3E8FF", fill_type="solid") # Leave
    fill_red = PatternFill(start_color="FEE2E2", end_color="FEE2E2", fill_type="solid") # Absent

    border_thin = Side(style="thin", color="CBD5E1")
    border_cell = Border(left=border_thin, right=border_thin, top=border_thin, bottom=border_thin)

    # 1. Main Title Banner (Row 1-2)
    ws.merge_cells("A1:L1")
    cell_title = ws["A1"]
    cell_title.value = f"MB SOLAR HUB — {cycle_title.upper()}"
    cell_title.font = font_title
    cell_title.fill = fill_banner
    cell_title.alignment = Alignment(horizontal="center", vertical="center")
    ws.row_dimensions[1].height = 28

    ws.merge_cells("A2:L2")
    cell_sub = ws["A2"]
    cell_sub.value = f"Attendance Cycle: {start_date.strftime('%d %B %Y')} to {end_date.strftime('%d %B %Y')} • Generated for Executive Review"
    cell_sub.font = font_subtitle
    cell_sub.fill = fill_banner
    cell_sub.alignment = Alignment(horizontal="center", vertical="center")
    ws.row_dimensions[2].height = 18

    # Row 3: Blank separator
    ws.row_dimensions[3].height = 8

    # Row 4: Column Headers
    headers = [
        "S.No",
        "Employee ID",
        "Staff Name",
        "Designation",
        "Category",
        "Cycle Days",
        "Present Days",
        "Weekly Offs",
        "Approved Leaves",
        "Late Days",
        "Late Delay (Mins)",
        "Absent (No Punch)"
    ]

    ws.row_dimensions[4].height = 24
    for col_idx, h in enumerate(headers, start=1):
        cell = ws.cell(row=4, column=col_idx, value=h)
        cell.font = font_header
        cell.fill = fill_header
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        cell.border = border_cell

    # Populate data rows
    row_idx = 5
    for s_no, emp in enumerate(staff_data_list, start=1):
        ws.row_dimensions[row_idx].height = 20
        cat_label = "Intern" if emp.get("employment_type") == "intern" else "Employee"

        ws.cell(row=row_idx, column=1, value=s_no).alignment = Alignment(horizontal="center", vertical="center")
        ws.cell(row=row_idx, column=2, value=emp.get("employee_code", "")).alignment = Alignment(horizontal="center", vertical="center")
        ws.cell(row=row_idx, column=3, value=emp.get("full_name", "")).alignment = Alignment(horizontal="left", vertical="center")
        ws.cell(row=row_idx, column=4, value=emp.get("designation", "")).alignment = Alignment(horizontal="left", vertical="center")
        ws.cell(row=row_idx, column=5, value=cat_label).alignment = Alignment(horizontal="center", vertical="center")
        ws.cell(row=row_idx, column=6, value=emp.get("total_days", 0)).alignment = Alignment(horizontal="center", vertical="center")

        # Present
        c_pres = ws.cell(row=row_idx, column=7, value=emp.get("present_count", 0))
        c_pres.alignment = Alignment(horizontal="center", vertical="center")
        c_pres.fill = fill_green
        c_pres.font = font_bold

        # Weekly Off
        ws.cell(row=row_idx, column=8, value=emp.get("weekly_off_count", 0)).alignment = Alignment(horizontal="center", vertical="center")

        # Leaves
        c_leave = ws.cell(row=row_idx, column=9, value=emp.get("leave_count", 0))
        c_leave.alignment = Alignment(horizontal="center", vertical="center")
        if emp.get("leave_count", 0) > 0:
            c_leave.fill = fill_purple
            c_leave.font = font_bold

        # Late Days
        c_late = ws.cell(row=row_idx, column=10, value=emp.get("late_count", 0))
        c_late.alignment = Alignment(horizontal="center", vertical="center")
        if emp.get("late_count", 0) > 0:
            c_late.fill = fill_amber
            c_late.font = font_bold

        # Late Mins
        ws.cell(row=row_idx, column=11, value=emp.get("late_minutes_total", 0)).alignment = Alignment(horizontal="center", vertical="center")

        # Absent
        c_abs = ws.cell(row=row_idx, column=12, value=emp.get("absent_count", 0))
        c_abs.alignment = Alignment(horizontal="center", vertical="center")
        if emp.get("absent_count", 0) > 0:
            c_abs.fill = fill_red
            c_abs.font = font_bold

        # Apply borders and zebra striping for non-highlighted cells
        for c in range(1, 13):
            cell = ws.cell(row=row_idx, column=c)
            cell.border = border_cell
            if c not in [7, 9, 10, 12] and row_idx % 2 == 0:
                cell.fill = fill_zebra

        row_idx += 1

    # Auto-adjust column widths
    for col in ws.columns:
        max_len = 0
        col_letter = get_column_letter(col[0].column)
        for cell in col:
            val_str = str(cell.value or "")
            if len(val_str) > max_len and "\n" not in val_str:
                max_len = len(val_str)
        ws.column_dimensions[col_letter].width = max(max_len + 3, 11)

    output = io.BytesIO()
    wb.save(output)
    output.seek(0)
    return output
