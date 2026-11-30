import io
import os
from datetime import datetime, date, timedelta
from typing import Optional, List, Dict, Any
from decimal import Decimal
from zoneinfo import ZoneInfo
from sqlalchemy.orm import Session
from sqlalchemy import and_, or_

import openpyxl
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from reportlab.lib.pagesizes import letter, A4
from reportlab.lib import colors
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle

from app.models.profile import Profile
from app.models.attendance import AttendanceRecord, LunchRecord
from app.models.daily_work import DailyWorkEntry
from app.models.request import CorrectionRequest, LeaveRequest
from app.models.schedule import Holiday, ScheduleOverride, EmployeeSchedule
from app.services.schedule_service import check_day_status, calculate_working_days, get_day_leave_context, IST
from sqlalchemy.orm import joinedload

HOURLY_SLOTS = [
    ("9:00 AM -10:00 AM", (9, 0), (10, 0)),
    ("10:00 AM -11:00 AM", (10, 0), (11, 0)),
    ("11:00 AM -12:00 PM", (11, 0), (12, 0)),
    ("12:00 PM - 1:00 PM", (12, 0), (13, 0)),
    ("1:00 PM - 2:00PM", (13, 0), (14, 0)), # Lunch slot
    ("2:00 PM - 3:00PM", (14, 0), (15, 0)),
    ("3:00 PM - 4:00PM", (15, 0), (16, 0)),
    ("4:00 PM - 5:00PM", (16, 0), (17, 0)),
    ("5:00 PM - 6:00PM", (17, 0), (18, 0)),
]

def format_time_ist(dt: Optional[datetime]) -> str:
    if not dt:
        return "--"
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=ZoneInfo("UTC")).astimezone(IST)
    else:
        dt = dt.astimezone(IST)
    return dt.strftime("%I:%M %p")

def get_employee_daily_data(db: Session, employee: Profile, target_date: date) -> Dict[str, Any]:
    day_status = check_day_status(db, employee.id, target_date)
    record = db.query(AttendanceRecord).filter(
        AttendanceRecord.employee_id == employee.id,
        AttendanceRecord.work_date == target_date
    ).first()

    # Lunch details
    lunch_out_str = "--"
    lunch_in_str = "--"
    lunch_late = 0
    lunch_missing_in = False
    if record and record.lunch_records:
        latest_lunch = record.lunch_records[-1]
        lunch_out_str = format_time_ist(latest_lunch.lunch_out_time)
        lunch_in_str = format_time_ist(latest_lunch.lunch_in_time)
        lunch_late = latest_lunch.late_minutes
        lunch_missing_in = latest_lunch.missing_lunch_in

    # Work activities
    works = db.query(DailyWorkEntry).filter(
        DailyWorkEntry.employee_id == employee.id,
        DailyWorkEntry.work_date == target_date
    ).order_by(DailyWorkEntry.created_at.asc()).all()

    work_list = []
    for w in works:
        work_list.append({
            "id": str(w.id),
            "description": w.work_description,
            "details": w.work_details or "",
            "start_time": w.start_time.strftime("%I:%M %p") if w.start_time else "",
            "end_time": w.end_time.strftime("%I:%M %p") if w.end_time else "",
            "raw_start": w.start_time,
            "raw_end": w.end_time,
            "is_submitted": w.is_submitted
        })

    # Unresolved correction
    unresolved = db.query(CorrectionRequest).filter(
        CorrectionRequest.employee_id == employee.id,
        CorrectionRequest.target_date == target_date,
        CorrectionRequest.status == "pending"
    ).first()

    status_label = "Absent"
    if day_status["is_holiday"]:
        status_label = f"Holiday ({day_status['holiday_name']})"
    elif day_status["is_weekly_off"]:
        status_label = "WEEK OFF"
    elif record:
        status_label = record.status.capitalize()

    return {
        "employee_id": str(employee.id),
        "employee_code": employee.employee_id,
        "employee_name": employee.full_name,
        "designation": employee.designation,
        "date": target_date,
        "attendance_status": status_label,
        "is_weekly_off": day_status["is_weekly_off"],
        "is_holiday": day_status["is_holiday"],
        "check_in_time": format_time_ist(record.check_in_time) if record else "--",
        "check_out_time": format_time_ist(record.check_out_time) if record else "--",
        "late_minutes": record.late_minutes if record else 0,
        "work_hours": record.work_hours if record else Decimal("0.00"),
        "lunch_out_time": lunch_out_str,
        "lunch_in_time": lunch_in_str,
        "lunch_late_minutes": lunch_late,
        "lunch_missing_in": lunch_missing_in,
        "work_entries": work_list,
        "has_unresolved_correction": bool(unresolved),
        "unresolved_correction_notes": unresolved.reason if unresolved else None
    }

def get_employee_range_data(db: Session, employee: Profile, start_date: date, end_date: date) -> Dict[str, Any]:
    # 1. Bulk prefetch holidays in range
    holidays = {
        h.holiday_date: h.name
        for h in db.query(Holiday).filter(Holiday.holiday_date.between(start_date, end_date)).all()
    }

    # 2. Bulk prefetch overrides in range
    overrides = {
        o.override_date: o
        for o in db.query(ScheduleOverride).filter(
            ScheduleOverride.employee_id == employee.id,
            ScheduleOverride.override_date.between(start_date, end_date)
        ).all()
    }

    # 3. Bulk prefetch schedules
    schedules = db.query(EmployeeSchedule).filter(
        EmployeeSchedule.employee_id == employee.id,
        EmployeeSchedule.effective_from <= end_date,
        or_(EmployeeSchedule.effective_to.is_(None), EmployeeSchedule.effective_to >= start_date)
    ).order_by(EmployeeSchedule.effective_from.desc()).all()

    def get_off_day_for_date(d: date) -> int:
        for s in schedules:
            if s.effective_from <= d and (s.effective_to is None or s.effective_to >= d):
                return s.weekly_off_day
        return -1  # Flexible (no fixed weekly off)

    # 4. Bulk prefetch attendance records with lunch records
    records_list = db.query(AttendanceRecord).options(
        joinedload(AttendanceRecord.lunch_records)
    ).filter(
        AttendanceRecord.employee_id == employee.id,
        AttendanceRecord.work_date.between(start_date, end_date)
    ).all()
    records_by_date = {r.work_date: r for r in records_list}

    # 5. Bulk prefetch daily work entries
    works_list = db.query(DailyWorkEntry).filter(
        DailyWorkEntry.employee_id == employee.id,
        DailyWorkEntry.work_date.between(start_date, end_date)
    ).order_by(DailyWorkEntry.created_at.asc()).all()
    works_by_date = {}
    for w in works_list:
        works_by_date.setdefault(w.work_date, []).append(w)

    # 6. Bulk prefetch pending corrections
    corrections_list = db.query(CorrectionRequest).filter(
        CorrectionRequest.employee_id == employee.id,
        CorrectionRequest.target_date.between(start_date, end_date),
        CorrectionRequest.status == "pending"
    ).all()
    corrections_by_date = {c.target_date: c for c in corrections_list}

    current = start_date
    daily_items = []
    total_hours = Decimal("0.00")
    present_days = 0
    late_days = 0
    weekly_off_days = 0
    leave_days = 0
    has_any_unresolved = False
    scheduled_working_days = 0

    while current <= end_date:
        if current in holidays:
            is_working = False
            is_off = False
            is_holiday = True
            holiday_name = holidays[current]
        elif current in overrides:
            ov = overrides[current]
            is_working = ov.is_working_day
            is_off = not ov.is_working_day
            is_holiday = False
            holiday_name = None
        else:
            off_day = get_off_day_for_date(current)
            is_off = (off_day is not None and 0 <= off_day <= 6 and current.weekday() == off_day)
            is_working = not is_off
            is_holiday = False
            holiday_name = None

        if is_working:
            scheduled_working_days += 1

        record = records_by_date.get(current)
        lunch_out_str = "--"
        lunch_in_str = "--"
        lunch_late = 0
        lunch_missing_in = False
        if record and record.lunch_records:
            latest_lunch = record.lunch_records[-1]
            lunch_out_str = format_time_ist(latest_lunch.lunch_out_time)
            lunch_in_str = format_time_ist(latest_lunch.lunch_in_time)
            lunch_late = latest_lunch.late_minutes
            lunch_missing_in = latest_lunch.missing_lunch_in

        work_list = []
        for w in works_by_date.get(current, []):
            work_list.append({
                "id": str(w.id),
                "description": w.work_description,
                "details": w.work_details or "",
                "start_time": w.start_time.strftime("%I:%M %p") if w.start_time else "",
                "end_time": w.end_time.strftime("%I:%M %p") if w.end_time else "",
                "raw_start": w.start_time,
                "raw_end": w.end_time,
                "is_submitted": w.is_submitted
            })

        unresolved = corrections_by_date.get(current)

        status_label = "Absent"
        if is_holiday:
            status_label = f"Holiday ({holiday_name})"
        elif is_off:
            status_label = "WEEK OFF"
        elif record:
            status_label = record.status.capitalize()

        day_leave_ctx = get_day_leave_context(db, employee.id, current)

        item = {
            "employee_id": str(employee.id),
            "employee_code": employee.employee_id,
            "employee_name": employee.full_name,
            "designation": employee.designation,
            "date": current,
            "attendance_status": status_label,
            "is_weekly_off": is_off,
            "is_holiday": is_holiday,
            "leave_context": day_leave_ctx,
            "check_in_time": format_time_ist(record.check_in_time) if record else "--",
            "check_out_time": format_time_ist(record.check_out_time) if record else "--",
            "late_minutes": record.late_minutes if record else 0,
            "work_hours": record.work_hours if record else Decimal("0.00"),
            "lunch_out_time": lunch_out_str,
            "lunch_in_time": lunch_in_str,
            "lunch_late_minutes": lunch_late,
            "lunch_missing_in": lunch_missing_in,
            "work_entries": work_list,
            "has_unresolved_correction": bool(unresolved),
            "unresolved_correction_notes": unresolved.reason if unresolved else None
        }

        daily_items.append(item)
        if "Present" in status_label or "Late" in status_label:
            present_days += 1
            if item["late_minutes"] > 0:
                late_days += 1
        elif is_off or "WEEK OFF" in status_label:
            weekly_off_days += 1
        elif "Leave" in status_label:
            leave_days += 1

        if item["work_hours"]:
            total_hours += Decimal(str(item["work_hours"]))
        if item["has_unresolved_correction"]:
            has_any_unresolved = True

        current += timedelta(days=1)

    return {
        "employee_id": str(employee.id),
        "employee_code": employee.employee_id,
        "employee_name": employee.full_name,
        "designation": employee.designation,
        "start_date": start_date,
        "end_date": end_date,
        "scheduled_working_days": scheduled_working_days,
        "present_days": present_days,
        "late_days": late_days,
        "weekly_off_days": weekly_off_days,
        "approved_leave_days": leave_days,
        "total_work_hours": total_hours,
        "daily_items": daily_items,
        "has_unresolved_corrections": has_any_unresolved
    }

def generate_weekly_excel_report(db: Session, employee: Profile, start_date: date, end_date: date) -> io.BytesIO:
    """
    Generates single-employee Weekly Activity & Attendance Excel file.
    Exact replica of MB Solar Hub's official Google Sheet template!
    """
    data = get_employee_range_data(db, employee, start_date, end_date)
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = employee.full_name[:30]

    # Fonts
    banner_font = Font(name="Calibri", size=13, bold=True, color="000000")
    header_font = Font(name="Calibri", size=10, bold=True, color="FFFFFF")
    bold_font = Font(name="Calibri", size=10, bold=True, color="000000")
    cell_font = Font(name="Calibri", size=9, color="1E293B")
    off_font = Font(name="Calibri", size=10, bold=True, color="475569")
    lunch_font = Font(name="Calibri", size=9, bold=True, color="6B21A8")

    # Fills matching MB Solar Hub official sheet
    yellow_fill = PatternFill(start_color="FFE033", end_color="FFE033", fill_type="solid") # Top yellow banner
    blue_header_fill = PatternFill(start_color="2B579A", end_color="2B579A", fill_type="solid") # Header blue
    lunch_fill = PatternFill(start_color="F3E8FF", end_color="F3E8FF", fill_type="solid") # Purple-ish lunch break
    off_fill = PatternFill(start_color="F1F5F9", end_color="F1F5F9", fill_type="solid") # Slate week off
    leave_fill = PatternFill(start_color="EDE9FE", end_color="EDE9FE", fill_type="solid") # Soft purple leave fill
    leave_font = Font(name="Calibri", size=10, bold=True, color="5B21B6")

    thin_border = Border(
        left=Side(style='thin', color='B0C4DE'),
        right=Side(style='thin', color='B0C4DE'),
        top=Side(style='thin', color='B0C4DE'),
        bottom=Side(style='thin', color='B0C4DE')
    )

    # 1. Yellow Header Banner (Row 1)
    ws.merge_cells("A1:J1")
    ws["A1"] = f"MB Solar Hub (India's #1 Solar Aggregator Platform) - Daily Activity - {employee.full_name}"
    ws["A1"].font = banner_font
    ws["A1"].fill = yellow_fill
    ws["A1"].alignment = Alignment(horizontal="center", vertical="center")
    ws.row_dimensions[1].height = 28

    # 2. Employee Info (Row 2)
    ws["A2"] = "Employee Name :"
    ws["B2"] = employee.full_name
    ws["E2"] = "Designation :"
    ws["F2"] = employee.designation
    ws["A2"].font = bold_font
    ws["B2"].font = cell_font
    ws["E2"].font = bold_font
    ws["F2"].font = cell_font
    ws.row_dimensions[2].height = 22

    # 3. Timings Header Label (Row 4 & 5)
    ws.merge_cells("B4:J4")
    ws["B4"] = "Timings"
    ws["B4"].font = bold_font
    ws["B4"].alignment = Alignment(horizontal="center", vertical="center")

    # 4. Table Headers (Row 6)
    headers = [
        "DATE",
        "9:00 AM -10:00 AM",
        "10:00 AM -11:00 AM",
        "11:00 AM -12:00 PM",
        "12:00 PM - 1:00 PM",
        "1:00 PM - 2:00PM",
        "2:00 PM - 3:00PM",
        "3:00 PM - 4:00PM",
        "4:00 PM - 5:00PM",
        "5:00 PM - 6:00PM"
    ]

    for col_idx, h in enumerate(headers, 1):
        cell = ws.cell(row=6, column=col_idx, value=h)
        cell.font = header_font
        cell.fill = blue_header_fill
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        cell.border = thin_border
    ws.row_dimensions[6].height = 28

    # 5. Populate Data Rows starting at Row 7
    current_row = 7
    for day in data["daily_items"]:
        d_val = day["date"]
        date_str = d_val.strftime("%Y-%m-%d")
        is_off = day["is_weekly_off"] or day["attendance_status"] == "WEEK OFF"

        ws.cell(row=current_row, column=1, value=date_str).font = bold_font
        ws.cell(row=current_row, column=1).alignment = Alignment(horizontal="center", vertical="center")
        ws.cell(row=current_row, column=1).border = thin_border

        is_on_leave = "leave" in (day.get("attendance_status") or "").lower()

        if is_off:
            # Entire row marked WEEK OFF
            for col_idx in range(2, 11):
                cell = ws.cell(row=current_row, column=col_idx, value="WEEK OFF" if col_idx == 6 else "")
                cell.font = off_font
                cell.fill = off_fill
                cell.border = thin_border
                cell.alignment = Alignment(horizontal="center", vertical="center")
            ws.row_dimensions[current_row].height = 24
        elif is_on_leave:
            # Entire row marked APPROVED LEAVE
            for col_idx in range(2, 11):
                cell = ws.cell(row=current_row, column=col_idx, value="APPROVED LEAVE" if col_idx == 6 else "")
                cell.font = leave_font
                cell.fill = leave_fill
                cell.border = thin_border
                cell.alignment = Alignment(horizontal="center", vertical="center")
            ws.row_dimensions[current_row].height = 24
        else:
            # Group daily work entries by slot or place into matching columns
            entries = day["work_entries"]
            # Fill default lunch slot
            ws.cell(row=current_row, column=6, value="LUNCH BREAK").font = lunch_font
            ws.cell(row=current_row, column=6).fill = lunch_fill
            ws.cell(row=current_row, column=6).alignment = Alignment(horizontal="center", vertical="center")

            # Map entries to columns
            # Column mapping: 2: 9-10, 3: 10-11, 4: 11-12, 5: 12-1, 6: Lunch, 7: 2-3, 8: 3-4, 9: 4-5, 10: 5-6
            for col_idx in [2, 3, 4, 5, 7, 8, 9, 10]:
                cell = ws.cell(row=current_row, column=col_idx)
                cell.font = cell_font
                cell.border = thin_border
                cell.alignment = Alignment(horizontal="left", vertical="top", wrap_text=True)

            # Assign work entries
            for i, w in enumerate(entries):
                text_content = w["description"]
                if w.get("details"):
                    text_content += f"\n{w['details']}"

                # Match by hour if start_time available
                placed = False
                if w.get("raw_start"):
                    h = w["raw_start"].hour
                    # Map hour to column
                    col_map = {9: 2, 10: 3, 11: 4, 12: 5, 14: 7, 15: 8, 16: 9, 17: 10}
                    if h in col_map:
                        target_col = col_map[h]
                        existing = ws.cell(row=current_row, column=target_col).value
                        ws.cell(row=current_row, column=target_col, value=(existing + "\n" if existing else "") + text_content)
                        placed = True

                if not placed:
                    # Place sequentially in open work slots (skipping column 6 lunch)
                    target_col = [2, 3, 4, 5, 7, 8, 9, 10][min(i, 7)]
                    existing = ws.cell(row=current_row, column=target_col).value
                    ws.cell(row=current_row, column=target_col, value=(existing + "\n" if existing else "") + text_content)

            # Ensure border on lunch slot too
            ws.cell(row=current_row, column=6).border = thin_border
            ws.row_dimensions[current_row].height = 42

        current_row += 1

    # Column widths
    ws.column_dimensions['A'].width = 13
    for c in ['B', 'C', 'D', 'E', 'G', 'H', 'I', 'J']:
        ws.column_dimensions[c].width = 24
    ws.column_dimensions['F'].width = 16

    output = io.BytesIO()
    wb.save(output)
    output.seek(0)
    return output

def generate_pdf_report(db: Session, employee: Profile, start_date: date, end_date: date) -> io.BytesIO:
    """
    Generates official individual employee PDF report using ReportLab.
    """
    data = get_employee_range_data(db, employee, start_date, end_date)
    output = io.BytesIO()
    doc = SimpleDocTemplate(output, pagesize=A4, rightMargin=25, leftMargin=25, topMargin=25, bottomMargin=25)
    styles = getSampleStyleSheet()

    title_style = ParagraphStyle(
        'ReportTitle',
        parent=styles['Heading1'],
        fontName='Helvetica-Bold',
        fontSize=15,
        textColor=colors.HexColor('#0F172A'),
        alignment=1,
        spaceAfter=6
    )

    meta_style = ParagraphStyle(
        'ReportMeta',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=9,
        textColor=colors.HexColor('#334155'),
        alignment=0
    )

    cell_style = ParagraphStyle(
        'TableCell',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=7.5,
        leading=10,
        textColor=colors.HexColor('#1E293B')
    )

    elements = []
    elements.append(Paragraph("<b>MB SOLAR HUB</b> — Official Work & Attendance Report", title_style))
    elements.append(Paragraph("<i>India's #1 Solar Aggregator Platform</i>", ParagraphStyle('Sub', parent=title_style, fontSize=9, textColor=colors.HexColor('#D97706'))))
    elements.append(Spacer(1, 10))

    meta_table = [
        [
            Paragraph(f"<b>Employee:</b> {employee.full_name} ({employee.employee_id})", meta_style),
            Paragraph(f"<b>Period:</b> {start_date.strftime('%d-%b-%Y')} to {end_date.strftime('%d-%b-%Y')}", meta_style)
        ],
        [
            Paragraph(f"<b>Designation:</b> {employee.designation}", meta_style),
            Paragraph(f"<b>Scheduled Days:</b> {data['scheduled_working_days']} | <b>Present:</b> {data['present_days']}", meta_style)
        ]
    ]
    t_meta = Table(meta_table, colWidths=[270, 270])
    t_meta.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,-1), colors.HexColor('#F8FAFC')),
        ('PADDING', (0,0), (-1,-1), 4),
        ('BOTTOMPADDING', (0,0), (-1,-1), 4),
    ]))
    elements.append(t_meta)
    elements.append(Spacer(1, 12))

    table_data = [
        ["Date", "Status", "In Time", "Out Time", "Work Hours", "Work Activities & Feedback"]
    ]

    for item in data["daily_items"]:
        d_str = item["date"].strftime("%d-%b")
        acts = []
        for w in item["work_entries"]:
            act_line = f"• <b>{w['description']}</b>"
            if w.get('details'):
                act_line += f": {w['details']}"
            acts.append(act_line)
        acts_para = Paragraph("<br/>".join(acts) if acts else "--", cell_style)

        table_data.append([
            item["date"].strftime("%d-%b-%Y"),
            item["attendance_status"],
            item["check_in_time"],
            item["check_out_time"],
            f"{item['work_hours']} hrs",
            acts_para
        ])

    main_table = Table(table_data, colWidths=[70, 65, 55, 55, 60, 235])
    main_table.setStyle(TableStyle([
        ('BACKGROUND', (0, 0), (-1, 0), colors.HexColor('#1E293B')),
        ('TEXTCOLOR', (0, 0), (-1, 0), colors.white),
        ('FONTNAME', (0, 0), (-1, 0), 'Helvetica-Bold'),
        ('FONTSIZE', (0, 0), (-1, 0), 8),
        ('ALIGN', (0, 0), (-2, -1), 'CENTER'),
        ('VALIGN', (0, 0), (-1, -1), 'TOP'),
        ('GRID', (0, 0), (-1, -1), 0.5, colors.HexColor('#CBD5E1')),
        ('PADDING', (0, 0), (-1, -1), 4),
    ]))
    elements.append(main_table)

    doc.build(elements)
    output.seek(0)
    return output

def generate_attendance_excel_report(db: Session, start_date: Optional[date] = None, end_date: Optional[date] = None) -> io.BytesIO:
    """
    Generates an office-wide Attendance Excel report with check-in, checkout, late minutes, lunch duration.
    """
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Attendance Summary"
    ws.views.sheetView[0].showGridLines = True

    # Styling
    font_banner = Font(name="Calibri", size=13, bold=True, color="0F172A")
    fill_banner = PatternFill(start_color="F59E0B", end_color="F59E0B", fill_type="solid")
    font_header = Font(name="Calibri", size=10, bold=True, color="FFFFFF")
    fill_header = PatternFill(start_color="1E293B", end_color="1E293B", fill_type="solid")
    font_data = Font(name="Calibri", size=10, color="000000")
    thin_border = Border(
        left=Side(style='thin', color='CBD5E1'),
        right=Side(style='thin', color='CBD5E1'),
        top=Side(style='thin', color='CBD5E1'),
        bottom=Side(style='thin', color='CBD5E1')
    )

    # Banner Row 1: Title
    ws.merge_cells("A1:K1")
    title_cell = ws["A1"]
    title_cell.value = "MB Solar Hub (India's #1 Solar Aggregator Platform) — Office Attendance Log"
    title_cell.font = font_banner
    title_cell.fill = fill_banner
    title_cell.alignment = Alignment(horizontal="center", vertical="center")
    ws.row_dimensions[1].height = 28

    headers = [
        "Date", "Employee ID", "Employee Name", "Designation",
        "Status", "Check In (IST)", "Check Out (IST)", "Late (Mins)",
        "Lunch Out", "Lunch In", "Work Hours"
    ]
    for col_idx, h in enumerate(headers, 1):
        cell = ws.cell(row=2, column=col_idx, value=h)
        cell.font = font_header
        cell.fill = fill_header
        cell.alignment = Alignment(horizontal="center", vertical="center")
        cell.border = thin_border
    ws.row_dimensions[2].height = 24

    query = db.query(AttendanceRecord).options(
        joinedload(AttendanceRecord.employee),
        joinedload(AttendanceRecord.lunch_records)
    )
    if start_date:
        query = query.filter(AttendanceRecord.work_date >= start_date)
    if end_date:
        query = query.filter(AttendanceRecord.work_date <= end_date)

    records = query.order_by(AttendanceRecord.work_date.desc()).all()

    for row_idx, r in enumerate(records, 3):
        emp_code = r.employee.employee_id if r.employee else "--"
        emp_name = r.employee.full_name if r.employee else "--"
        emp_desig = r.employee.designation if r.employee else "--"
        check_in_str = format_time_ist(r.check_in_time)
        check_out_str = format_time_ist(r.check_out_time)
        lunch_out_str = "--"
        lunch_in_str = "--"
        if r.lunch_records:
            latest_l = r.lunch_records[-1]
            lunch_out_str = format_time_ist(latest_l.lunch_out_time)
            lunch_in_str = format_time_ist(latest_l.lunch_in_time)

        status_norm = (r.status or "").lower()
        if status_norm == "on_leave":
            status_display = "ON LEAVE"
            check_in_str = "--"
            check_out_str = "--"
            late_val = "--"
        elif status_norm == "half_day":
            status_display = "HALF DAY"
            late_val = f"{r.late_minutes}m" if r.late_minutes > 0 else "0"
        else:
            status_display = r.status.replace("_", " ").upper()
            late_val = f"{r.late_minutes}m" if r.late_minutes > 0 else "0"

        row_vals = [
            r.work_date.strftime("%Y-%m-%d"),
            emp_code,
            emp_name,
            emp_desig,
            status_display,
            check_in_str,
            check_out_str,
            late_val,
            lunch_out_str,
            lunch_in_str,
            float(r.work_hours or 0.0)
        ]

        for col_idx, val in enumerate(row_vals, 1):
            cell = ws.cell(row=row_idx, column=col_idx, value=val)
            cell.font = font_data
            cell.border = thin_border
            align_h = "center" if col_idx in [1, 2, 5, 6, 7, 8, 9, 10, 11] else "left"
            cell.alignment = Alignment(horizontal=align_h, vertical="center")

        ws.row_dimensions[row_idx].height = 20

    for col in ws.columns:
        max_len = max(len(str(cell.value or '')) for cell in col)
        col_letter = openpyxl.utils.get_column_letter(col[0].column)
        ws.column_dimensions[col_letter].width = max(max_len + 4, 12)

    output = io.BytesIO()
    wb.save(output)
    output.seek(0)
    return output

