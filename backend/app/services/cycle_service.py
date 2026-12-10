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
from app.models.schedule import ScheduleOverride
from app.services.schedule_service import get_employee_weekly_off_day, get_now_ist, to_ist

def format_ist_time(dt: Optional[datetime]) -> Optional[str]:
    """Formats a datetime strictly in Indian Standard Time (Asia/Kolkata) with AM/PM"""
    if not dt:
        return None
    return to_ist(dt).strftime("%I:%M %p")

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


def get_cycle_year_month_for_date(staff_type: str, target_date: date) -> Tuple[int, int]:
    """Returns (cycle_year, cycle_month) containing target_date."""
    is_intern = (staff_type or "").lower() == "intern"
    cut_day = 15 if is_intern else 21
    if target_date.day >= cut_day:
        if target_date.month == 12:
            return target_date.year + 1, 1
        return target_date.year, target_date.month + 1
    return target_date.year, target_date.month


def calculate_weekly_off_balance(
    db: Session,
    employee: Profile,
    target_year: int,
    target_month: int,
    include_pending: bool = False
) -> Dict[str, Any]:
    """
    Calculates Weekly Off balance for an employee up to (target_year, target_month):
    - Full cycle: 4 week-offs earned; mid-cycle joiner: min(4, active_days // 7).
    - Unused week-offs carry forward across cycles from joining_date.
    """
    staff_type = employee.employment_type or "employee"
    today_ist = get_now_ist().date()
    joining = employee.joining_date or today_ist
    j_year, j_month = get_cycle_year_month_for_date(staff_type, joining)
    target_start, target_end = get_cycle_bounds(staff_type, target_year, target_month)

    if (target_year, target_month) < (j_year, j_month):
        return {
            "carried_forward": 0,
            "cycle_earned": 0,
            "total_available": 0,
            "used": 0,
            "remaining": 0,
            "this_week_used": 0,
            "this_week_remaining": 0,
            "cycle_start": target_start.isoformat(),
            "cycle_end": target_end.isoformat(),
        }

    join_cycle_start, _ = get_cycle_bounds(staff_type, j_year, j_month)
    statuses = ["approved", "pending"] if include_pending else ["approved"]

    wo_leaves = db.query(LeaveRequest).filter(
        LeaveRequest.employee_id == employee.id,
        LeaveRequest.status.in_(statuses),
        LeaveRequest.start_date <= target_end,
        LeaveRequest.end_date >= join_cycle_start
    ).all()

    used_dates = set()
    for l in wo_leaves:
        if "weekly_off" in (l.leave_type or "").lower():
            c = max(l.start_date, join_cycle_start)
            while c <= min(l.end_date, target_end):
                used_dates.add(c)
                c += timedelta(days=1)

    overrides = db.query(ScheduleOverride).filter(
        ScheduleOverride.employee_id == employee.id,
        ScheduleOverride.override_date >= join_cycle_start,
        ScheduleOverride.override_date <= target_end
    ).all()
    ov_map = {ov.override_date: ov.is_working_day for ov in overrides}
    for d, is_working in ov_map.items():
        if not is_working:
            used_dates.add(d)

    att_wo = db.query(AttendanceRecord).filter(
        AttendanceRecord.employee_id == employee.id,
        AttendanceRecord.status == "weekly_off",
        AttendanceRecord.work_date >= join_cycle_start,
        AttendanceRecord.work_date <= target_end
    ).all()
    for r in att_wo:
        used_dates.add(r.work_date)

    fixed_off_day = get_employee_weekly_off_day(db, employee.id, today_ist)
    if fixed_off_day is not None and 0 <= fixed_off_day <= 6:
        cur_d = max(joining, join_cycle_start)
        limit_d = min(today_ist, target_end)
        while cur_d <= limit_d:
            if cur_d.weekday() == fixed_off_day and ov_map.get(cur_d, True) is True:
                used_dates.add(cur_d)
            cur_d += timedelta(days=1)

    running_carry = 0
    y, m = j_year, j_month
    result_bal = {
        "carried_forward": 0,
        "cycle_earned": 0,
        "total_available": 0,
        "used": 0,
        "remaining": 0,
        "cycle_start": target_start.isoformat(),
        "cycle_end": target_end.isoformat(),
    }

    while (y, m) <= (target_year, target_month):
        c_start, c_end = get_cycle_bounds(staff_type, y, m)
        active_start = max(joining, c_start)
        if active_start > c_end:
            earned = 0
        else:
            active_days = (c_end - active_start).days + 1
            earned = min(4, (active_days + 3) // 7)

        used_in_c = sum(1 for d in used_dates if c_start <= d <= c_end and d >= active_start)

        if (y, m) == (target_year, target_month):
            total_avail = running_carry + earned
            rem = max(0, total_avail - used_in_c)
            week_start = today_ist - timedelta(days=today_ist.weekday())
            week_end = week_start + timedelta(days=6)
            this_week_used = sum(1 for d in used_dates if week_start <= d <= week_end)
            this_week_rem = max(0, min(1 - this_week_used, rem))
            result_bal = {
                "carried_forward": running_carry,
                "cycle_earned": earned,
                "total_available": total_avail,
                "used": used_in_c,
                "remaining": rem,
                "this_week_used": this_week_used,
                "this_week_remaining": this_week_rem,
                "cycle_start": c_start.isoformat(),
                "cycle_end": c_end.isoformat(),
            }
            break
        else:
            running_carry = max(0, running_carry + earned - used_in_c)

        if m == 12:
            y, m = y + 1, 1
        else:
            m += 1

    return result_bal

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

    # Fetch approved leaves (separate full-day leaves, half-days, permissions, and weekly offs)
    approved_leaves = db.query(LeaveRequest).filter(
        LeaveRequest.employee_id == employee.id,
        LeaveRequest.status == "approved",
        LeaveRequest.start_date <= end_date,
        LeaveRequest.end_date >= start_date
    ).all()

    leave_dates = set()
    half_day_leave_dates = set()
    permission_dates = set()
    weekly_off_leave_dates = set()
    for l in approved_leaves:
        ltype = (l.leave_type or "").lower()
        curr = max(l.start_date, start_date)
        while curr <= min(l.end_date, end_date):
            if "weekly_off" in ltype:
                weekly_off_leave_dates.add(curr)
            elif "permission" in ltype:
                permission_dates.add(curr)
            elif "half" in ltype:
                half_day_leave_dates.add(curr)
            else:
                leave_dates.add(curr)
            curr += timedelta(days=1)

    # Fetch date-specific schedule overrides
    overrides_list = db.query(ScheduleOverride).filter(
        ScheduleOverride.employee_id == employee.id,
        ScheduleOverride.override_date >= start_date,
        ScheduleOverride.override_date <= end_date
    ).all()
    overrides_by_date = {ov.override_date: ov for ov in overrides_list}

    daily_records = []
    present_count = 0
    late_count = 0
    late_minutes_total = 0
    leave_count = 0
    weekly_off_count = 0
    absent_count = 0

    leave_dates_list = []
    absent_dates_list = []
    late_dates_list = []

    curr_date = start_date
    joining_date = employee.joining_date or date.today()

    while curr_date <= end_date:
        is_pre_joining = (curr_date < joining_date)
        ov = overrides_by_date.get(curr_date)
        att = att_by_date.get(curr_date)
        if ov is not None:
            is_off = not ov.is_working_day
        elif curr_date in weekly_off_leave_dates or (att and att.status == "weekly_off"):
            is_off = True
        else:
            is_off = (weekly_off_day is not None and 0 <= weekly_off_day <= 6 and curr_date.weekday() == weekly_off_day)
        is_leave = (curr_date in leave_dates)
        is_future = (curr_date > today)

        status_label = "upcoming"
        check_in_str = None
        check_out_str = None
        late_mins = 0
        remarks = "Upcoming"

        if is_pre_joining:
            status_label = "not_joined"
            remarks = f"Not Joined Yet (Joined {joining_date.strftime('%d %b %Y')})"
        elif is_future:
            status_label = "upcoming"
            remarks = "Upcoming Date"
        elif att and att.status == "on_leave":
            status_label = "on_leave"
            leave_count += 1
            leave_dates_list.append(curr_date.strftime("%d %b"))
            remarks = "Approved Leave"
        elif is_leave:
            status_label = "on_leave"
            leave_count += 1
            leave_dates_list.append(curr_date.strftime("%d %b"))
            remarks = "Approved Leave"
        elif att and att.status in ["present", "late", "half_day"]:
            if att.status == "late":
                status_label = "late"
                late_count += 1
                present_count += 1
                late_mins = att.late_minutes or 0
                late_minutes_total += late_mins
                late_dates_list.append(f"{curr_date.strftime('%d %b')} (+{late_mins}m)")
                remarks = "Late Arrival"
            elif att.status == "half_day":
                status_label = "half_day"
                present_count += 1
                remarks = "Half Day Present"
            else:
                status_label = "present"
                present_count += 1
                remarks = "Approved Permission (1-2h)" if curr_date in permission_dates else "Present On Time"

            if att.check_in_time:
                check_in_str = format_ist_time(att.check_in_time)
            if att.check_out_time:
                check_out_str = format_ist_time(att.check_out_time)
        elif curr_date in half_day_leave_dates:
            status_label = "half_day"
            present_count += 1
            remarks = "Approved Half Day"
        elif curr_date in permission_dates:
            status_label = "present"
            present_count += 1
            remarks = "Approved Permission (1-2h)"
        elif is_off:
            status_label = "weekly_off"
            weekly_off_count += 1
            remarks = f"Weekly Off ({curr_date.strftime('%A')})"
        else:
            status_label = "absent"
            absent_count += 1
            absent_dates_list.append(curr_date.strftime("%d %b"))
            remarks = "Absent - No Punch Recorded"

        daily_records.append({
            "date": curr_date.isoformat(),
            "day_name": curr_date.strftime("%a"),
            "formatted_date": curr_date.strftime("%d %b %Y"),
            "status": status_label,
            "check_in_time": check_in_str,
            "check_out_time": check_out_str,
            "late_minutes": late_mins,
            "is_weekly_off": is_off,
            "is_leave": is_leave,
            "remarks": remarks
        })

        curr_date += timedelta(days=1)

    total_days = (end_date - start_date).days + 1
    staff_type = employee.employment_type or "employee"
    c_year, c_month = get_cycle_year_month_for_date(staff_type, end_date)
    wo_balance = calculate_weekly_off_balance(db, employee, c_year, c_month)

    return {
        "employee_id": employee.id,
        "employee_code": employee.employee_id,
        "full_name": employee.full_name,
        "designation": employee.designation,
        "role": employee.role,
        "employment_type": staff_type,
        "cycle_start": start_date.isoformat(),
        "cycle_end": end_date.isoformat(),
        "total_days": total_days,
        "present_count": present_count,
        "late_count": late_count,
        "late_minutes_total": late_minutes_total,
        "leave_count": leave_count,
        "leave_dates_str": ", ".join(leave_dates_list) if leave_dates_list else "None",
        "leave_dates_list": leave_dates_list,
        "weekly_off_count": weekly_off_count,
        "weekly_off_balance": wo_balance,
        "absent_count": absent_count,
        "absent_dates_str": ", ".join(absent_dates_list) if absent_dates_list else "None",
        "absent_dates_list": absent_dates_list,
        "late_dates_str": ", ".join(late_dates_list) if late_dates_list else "None",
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
    ws.merge_cells("A1:P1")
    cell_title = ws["A1"]
    cell_title.value = f"MB SOLAR HUB — {cycle_title.upper()}"
    cell_title.font = font_title
    cell_title.fill = fill_banner
    cell_title.alignment = Alignment(horizontal="center", vertical="center")
    ws.row_dimensions[1].height = 28

    ws.merge_cells("A2:P2")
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
        "Week-Off Total",
        "Week-Off Used",
        "Week-Off Remaining",
        "Approved Leaves",
        "Approved Leave Dates",
        "Late Days",
        "Late Delay (Mins)",
        "Absent (No Punch)",
        "Absent Dates"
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
        ws.row_dimensions[row_idx].height = 22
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

        # Weekly Off Balance (Total, Used, Remaining)
        wo_bal = emp.get("weekly_off_balance") or {}
        ws.cell(row=row_idx, column=8, value=wo_bal.get("total_available", 0)).alignment = Alignment(horizontal="center", vertical="center")
        ws.cell(row=row_idx, column=9, value=wo_bal.get("used", emp.get("weekly_off_count", 0))).alignment = Alignment(horizontal="center", vertical="center")
        ws.cell(row=row_idx, column=10, value=wo_bal.get("remaining", 0)).alignment = Alignment(horizontal="center", vertical="center")

        # Leaves Count
        c_leave = ws.cell(row=row_idx, column=11, value=emp.get("leave_count", 0))
        c_leave.alignment = Alignment(horizontal="center", vertical="center")
        if emp.get("leave_count", 0) > 0:
            c_leave.fill = fill_purple
            c_leave.font = font_bold

        # Approved Leave Dates
        c_leave_dates = ws.cell(row=row_idx, column=12, value=emp.get("leave_dates_str", "None"))
        c_leave_dates.alignment = Alignment(horizontal="left", vertical="center", wrap_text=True)
        if emp.get("leave_count", 0) > 0:
            c_leave_dates.fill = fill_purple
            c_leave_dates.font = font_bold

        # Late Days
        c_late = ws.cell(row=row_idx, column=13, value=emp.get("late_count", 0))
        c_late.alignment = Alignment(horizontal="center", vertical="center")
        if emp.get("late_count", 0) > 0:
            c_late.fill = fill_amber
            c_late.font = font_bold

        # Late Mins
        ws.cell(row=row_idx, column=14, value=emp.get("late_minutes_total", 0)).alignment = Alignment(horizontal="center", vertical="center")

        # Absent Count
        c_abs = ws.cell(row=row_idx, column=15, value=emp.get("absent_count", 0))
        c_abs.alignment = Alignment(horizontal="center", vertical="center")
        if emp.get("absent_count", 0) > 0:
            c_abs.fill = fill_red
            c_abs.font = font_bold

        # Absent Dates
        c_abs_dates = ws.cell(row=row_idx, column=16, value=emp.get("absent_dates_str", "None"))
        c_abs_dates.alignment = Alignment(horizontal="left", vertical="center", wrap_text=True)
        if emp.get("absent_count", 0) > 0:
            c_abs_dates.fill = fill_red
            c_abs_dates.font = font_bold

        # Apply borders and zebra striping for non-highlighted cells
        for c in range(1, 17):
            cell = ws.cell(row=row_idx, column=c)
            cell.border = border_cell
            if c not in [7, 11, 12, 13, 15, 16] and row_idx % 2 == 0:
                cell.fill = fill_zebra

        row_idx += 1

    # Auto-adjust column widths for Sheet 1
    for col in ws.columns:
        max_len = 0
        col_letter = get_column_letter(col[0].column)
        for cell in col:
            val_str = str(cell.value or "")
            if len(val_str) > max_len and "\n" not in val_str:
                max_len = len(val_str)
        # Give generous width to dates columns (12 and 16)
        if col_letter in ['L', 'P']:
            ws.column_dimensions[col_letter].width = max(max_len + 3, 24)
        else:
            ws.column_dimensions[col_letter].width = max(max_len + 3, 11)

    # -------------------------------------------------------------
    # 2. Sheet 2: Daily Attendance Breakdown (Full Date-by-Date Log)
    # -------------------------------------------------------------
    ws_daily = wb.create_sheet(title="Daily Attendance Breakdown")

    ws_daily.merge_cells("A1:J1")
    t2 = ws_daily["A1"]
    t2.value = f"MB SOLAR HUB — DETAILED DAILY ATTENDANCE BREAKDOWN"
    t2.font = font_title
    t2.fill = fill_banner
    t2.alignment = Alignment(horizontal="center", vertical="center")
    ws_daily.row_dimensions[1].height = 28

    ws_daily.merge_cells("A2:J2")
    sub2 = ws_daily["A2"]
    sub2.value = f"Attendance Cycle: {start_date.strftime('%d %B %Y')} to {end_date.strftime('%d %B %Y')} • Generated for Executive Review"
    sub2.font = font_subtitle
    sub2.fill = fill_banner
    sub2.alignment = Alignment(horizontal="center", vertical="center")
    ws_daily.row_dimensions[2].height = 18

    ws_daily.row_dimensions[3].height = 8

    daily_headers = [
        "S.No",
        "Employee ID",
        "Staff Name",
        "Date",
        "Day",
        "Status",
        "Check In",
        "Check Out",
        "Delay (Mins)",
        "Remarks / Details"
    ]

    ws_daily.row_dimensions[4].height = 24
    for col_idx, h in enumerate(daily_headers, start=1):
        cell = ws_daily.cell(row=4, column=col_idx, value=h)
        cell.font = font_header
        cell.fill = fill_header
        cell.alignment = Alignment(horizontal="center", vertical="center")
        cell.border = border_cell

    d_row = 5
    d_sno = 1
    for emp in staff_data_list:
        for d in emp.get("daily_records", []):
            ws_daily.row_dimensions[d_row].height = 19
            status = d.get("status", "")

            ws_daily.cell(row=d_row, column=1, value=d_sno).alignment = Alignment(horizontal="center", vertical="center")
            ws_daily.cell(row=d_row, column=2, value=emp.get("employee_code", "")).alignment = Alignment(horizontal="center", vertical="center")
            ws_daily.cell(row=d_row, column=3, value=emp.get("full_name", "")).alignment = Alignment(horizontal="left", vertical="center")
            ws_daily.cell(row=d_row, column=4, value=d.get("formatted_date", "")).alignment = Alignment(horizontal="center", vertical="center")
            ws_daily.cell(row=d_row, column=5, value=d.get("day_name", "")).alignment = Alignment(horizontal="center", vertical="center")

            # Status Cell with color coding
            status_display = status.replace("_", " ").title()
            c_st = ws_daily.cell(row=d_row, column=6, value=status_display)
            c_st.alignment = Alignment(horizontal="center", vertical="center")
            c_st.font = font_bold
            if status == "present":
                c_st.fill = fill_green
            elif status == "late":
                c_st.fill = fill_amber
            elif status == "on_leave":
                c_st.fill = fill_purple
            elif status == "absent":
                c_st.fill = fill_red

            ws_daily.cell(row=d_row, column=7, value=d.get("check_in_time") or "--").alignment = Alignment(horizontal="center", vertical="center")
            ws_daily.cell(row=d_row, column=8, value=d.get("check_out_time") or "--").alignment = Alignment(horizontal="center", vertical="center")

            late_val = "Late" if d.get("status") == "late" else "--"
            ws_daily.cell(row=d_row, column=9, value=late_val).alignment = Alignment(horizontal="center", vertical="center")

            ws_daily.cell(row=d_row, column=10, value=d.get("remarks", "")).alignment = Alignment(horizontal="left", vertical="center")

            for c in range(1, 11):
                cell = ws_daily.cell(row=d_row, column=c)
                cell.border = border_cell
                if c != 6 and d_row % 2 == 0:
                    cell.fill = fill_zebra

            d_row += 1
            d_sno += 1

    # Auto-adjust column widths for Sheet 2
    for col in ws_daily.columns:
        max_len = 0
        col_letter = get_column_letter(col[0].column)
        for cell in col:
            val_str = str(cell.value or "")
            if len(val_str) > max_len and "\n" not in val_str:
                max_len = len(val_str)
        ws_daily.column_dimensions[col_letter].width = max(max_len + 3, 12)

    output = io.BytesIO()
    wb.save(output)
    output.seek(0)
    return output
