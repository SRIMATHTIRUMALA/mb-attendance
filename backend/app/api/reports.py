from fastapi import APIRouter, Depends, HTTPException, status, Query
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session
from typing import List, Optional, Dict, Any
from datetime import date, datetime, timedelta
from decimal import Decimal

from app.db.database import get_db
from app.core.security import get_current_user, require_admin
from app.models.profile import Profile
from app.models.attendance import AttendanceRecord, LunchRecord
from app.models.daily_work import DailyWorkEntry
from app.models.request import LeaveRequest, CorrectionRequest
from app.services.report_service import (
    get_employee_daily_data,
    get_employee_range_data,
    generate_weekly_excel_report,
    generate_attendance_excel_report,
    generate_pdf_report
)
from app.services.cycle_service import (
    get_cycle_bounds,
    get_active_cycle_for_today,
    calculate_employee_cycle_data,
    generate_cycle_attendance_excel
)
from app.services.email_service import (
    trigger_scheduled_management_report,
    get_sir_email_recipient,
    send_email_with_attachments
)
from app.services.schedule_service import get_now_ist, check_day_status

router = APIRouter(prefix="/reports", tags=["Reports & Analytics"])

@router.get("/summary")
def get_dashboard_summary(
    target_date: Optional[date] = Query(None),
    db: Session = Depends(get_db),
    current_user: Profile = Depends(require_admin)
):
    """Admin dashboard stats overview - Optimized bulk queries"""
    today = target_date or get_now_ist().date()
    staff = db.query(Profile).filter(Profile.is_active == True, Profile.role != 'admin').all()
    staff_ids = [e.id for e in staff]
    total_employees = len(staff_ids)

    present_count = 0
    late_count = 0
    on_leave_count = 0
    today_roster = []

    if staff_ids:
        att_records = db.query(AttendanceRecord).filter(
            AttendanceRecord.work_date == today,
            AttendanceRecord.employee_id.in_(staff_ids)
        ).all()

        present_ids = set()
        for att in att_records:
            if att.status == "on_leave":
                on_leave_count += 1
            elif att.status in ["present", "late", "half_day"] and att.check_in_time:
                present_ids.add(att.employee_id)
                if att.late_minutes and att.late_minutes > 0 and att.status == "late":
                    late_count += 1

            today_roster.append({
                "id": att.id,
                "employee_id": att.employee_id,
                "employee_name": att.employee.full_name if att.employee else "Staff Member",
                "employee_code": att.employee.employee_id if att.employee else "",
                "designation": att.employee.designation if att.employee else "",
                "status": att.status,
                "check_in_time": att.check_in_time.isoformat() if (att.check_in_time and att.status != "on_leave") else None,
                "check_out_time": att.check_out_time.isoformat() if (att.check_out_time and att.status != "on_leave") else None,
                "late_minutes": 0 if att.status == "on_leave" else (att.late_minutes or 0),
                "check_in_mode": att.check_in_mode,
            })
        present_count = len(present_ids)

    not_checked_in = max(0, total_employees - present_count - on_leave_count)
    pending_corrections = db.query(CorrectionRequest).filter(CorrectionRequest.status == "pending").count()
    pending_leaves = db.query(LeaveRequest).filter(LeaveRequest.status == "pending").count()

    return {
        "date": today,
        "total_employees": total_employees,
        "present_count": present_count,
        "late_count": late_count,
        "on_leave_count": on_leave_count,
        "not_checked_in": not_checked_in,
        "weekly_off_count": not_checked_in,
        "absent_count": 0,
        "lunch_delays_count": 0,
        "missing_punches_count": 0,
        "work_submitted_count": 0,
        "pending_corrections_count": pending_corrections,
        "pending_leaves_count": pending_leaves,
        "pending_approvals_total": pending_corrections + pending_leaves,
        "today_roster": today_roster
    }

@router.get("/daily")
def get_daily_report(
    target_date: Optional[date] = Query(None),
    employee_id: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: Profile = Depends(get_current_user)
):
    d_val = target_date or get_now_ist().date()
    
    # If specific employee requested
    target_emp_id = employee_id or current_user.id
    if current_user.role != "admin" and target_emp_id != current_user.id:
        raise HTTPException(status_code=403, detail="Cannot access other employee's report")

    emp = db.query(Profile).filter(Profile.id == target_emp_id).first()
    if not emp:
        raise HTTPException(status_code=404, detail="Employee not found")

    return get_employee_daily_data(db, emp, d_val)

@router.get("/weekly")
def get_weekly_report(
    start_date: Optional[date] = Query(None),
    end_date: Optional[date] = Query(None),
    employee_id: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: Profile = Depends(get_current_user)
):
    now = get_now_ist().date()
    # Default to current week (Monday to Sunday)
    s_date = start_date or (now - timedelta(days=now.weekday()))
    e_date = end_date or (s_date + timedelta(days=6))

    if employee_id:
        target_emp_id = employee_id
    elif current_user.role == "admin":
        # Admin reviewing sheets defaults to first active employee, never admin self
        first_emp = db.query(Profile).filter(Profile.role != "admin", Profile.is_active == True).order_by(Profile.employee_id).first()
        target_emp_id = first_emp.id if first_emp else current_user.id
    else:
        target_emp_id = current_user.id

    if current_user.role != "admin" and target_emp_id != current_user.id:
        raise HTTPException(status_code=403, detail="Cannot access other employee's report")

    emp = db.query(Profile).filter(Profile.id == target_emp_id).first()
    if not emp:
        raise HTTPException(status_code=404, detail="Employee not found")

    return get_employee_range_data(db, emp, s_date, e_date)

@router.get("/download/excel")
def download_weekly_excel(
    start_date: Optional[date] = Query(None),
    end_date: Optional[date] = Query(None),
    employee_id: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: Profile = Depends(get_current_user)
):
    """
    Downloads Excel report for the employee.
    Used by employees to share their weekly activity report via WhatsApp!
    """
    now = get_now_ist().date()
    s_date = start_date or (now - timedelta(days=now.weekday()))
    e_date = end_date or (s_date + timedelta(days=6))

    if employee_id:
        target_emp_id = employee_id
    elif current_user.role == "admin":
        first_emp = db.query(Profile).filter(Profile.role != "admin", Profile.is_active == True).order_by(Profile.employee_id).first()
        target_emp_id = first_emp.id if first_emp else current_user.id
    else:
        target_emp_id = current_user.id

    if current_user.role != "admin" and target_emp_id != current_user.id:
        raise HTTPException(status_code=403, detail="Cannot download other employee's report")

    emp = db.query(Profile).filter(Profile.id == target_emp_id).first()
    if not emp:
        raise HTTPException(status_code=404, detail="Employee not found")

    stream = generate_weekly_excel_report(db, emp, s_date, e_date)
    filename = f"MB_Solar_Hub_Report_{emp.employee_id}_{s_date.strftime('%Y%m%d')}.xlsx"
    return StreamingResponse(
        stream,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f"attachment; filename={filename}"}
    )


@router.post("/test-email")
def send_test_email(
    db: Session = Depends(get_db),
    current_user: Profile = Depends(require_admin)
):
    """Admin-only 1-click test email to verify Gmail SMTP configuration."""
    recipient = get_sir_email_recipient(db)
    subject = "[MB Solar Hub] Test Email — Gmail Notifications Active"
    body_html = """
<div style="font-family: Arial, sans-serif; max-width: 600px; margin: auto; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden;">
  <div style="background: #0f172a; color: #ffffff; padding: 16px 20px;">
    <h2 style="margin: 0; font-size: 16px;">MB Solar Hub — Test Email</h2>
  </div>
  <div style="padding: 20px; color: #1e293b; font-size: 14px; line-height: 1.6;">
    <p>Hello Admin,</p>
    <p>This is a 1-click test email from <strong>MB Solar Hub Attendance</strong>. Your Gmail notification module is configured and working properly.</p>
  </div>
</div>
"""
    success, error = send_email_with_attachments(recipient, subject, body_html)
    return {"success": success, "recipient": recipient, "error": error}

@router.get("/download/attendance-excel")
def download_attendance_excel(
    start_date: Optional[date] = Query(None),
    end_date: Optional[date] = Query(None),
    db: Session = Depends(get_db),
    current_user: Profile = Depends(require_admin)
):
    """
    Downloads office-wide attendance records log in Excel for Sir.
    """
    stream = generate_attendance_excel_report(db, start_date, end_date)
    today_str = get_now_ist().date().strftime('%Y%m%d')
    filename = f"MB_Solar_Hub_Office_Attendance_{today_str}.xlsx"
    return StreamingResponse(
        stream,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f"attachment; filename={filename}"}
    )


@router.post("/test-email")
def send_test_email(
    db: Session = Depends(get_db),
    current_user: Profile = Depends(require_admin)
):
    """Admin-only 1-click test email to verify Gmail SMTP configuration."""
    recipient = get_sir_email_recipient(db)
    subject = "[MB Solar Hub] Test Email — Gmail Notifications Active"
    body_html = """
<div style="font-family: Arial, sans-serif; max-width: 600px; margin: auto; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden;">
  <div style="background: #0f172a; color: #ffffff; padding: 16px 20px;">
    <h2 style="margin: 0; font-size: 16px;">MB Solar Hub — Test Email</h2>
  </div>
  <div style="padding: 20px; color: #1e293b; font-size: 14px; line-height: 1.6;">
    <p>Hello Admin,</p>
    <p>This is a 1-click test email from <strong>MB Solar Hub Attendance</strong>. Your Gmail notification module is configured and working properly.</p>
  </div>
</div>
"""
    success, error = send_email_with_attachments(recipient, subject, body_html)
    return {"success": success, "recipient": recipient, "error": error}

@router.get("/download/pdf")
def download_pdf(
    start_date: Optional[date] = Query(None),
    end_date: Optional[date] = Query(None),
    employee_id: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: Profile = Depends(get_current_user)
):
    now = get_now_ist().date()
    s_date = start_date or (now - timedelta(days=now.weekday()))
    e_date = end_date or (s_date + timedelta(days=6))

    target_emp_id = employee_id or current_user.id
    if current_user.role != "admin" and target_emp_id != current_user.id:
        raise HTTPException(status_code=403, detail="Cannot download other employee's report")

    emp = db.query(Profile).filter(Profile.id == target_emp_id).first()
    if not emp:
        raise HTTPException(status_code=404, detail="Employee not found")

    stream = generate_pdf_report(db, emp, s_date, e_date)
    filename = f"MB_Solar_Hub_Report_{emp.employee_id}_{s_date.strftime('%Y%m%d')}.pdf"
    return StreamingResponse(
        stream,
        media_type="application/pdf",
        headers={"Content-Disposition": f"attachment; filename={filename}"}
    )

@router.post("/trigger-digest")
def trigger_digest(
    report_type: str = Query("daily"),
    db: Session = Depends(get_db),
    current_user: Profile = Depends(require_admin)
):
    """Admin triggers scheduled email digest to Sir"""
    res = trigger_scheduled_management_report(db, report_type=report_type)
    return res

@router.get("/cycle-summary")
def get_cycle_summary(
    staff_type: str = Query("employee"), # 'employee' or 'intern'
    month_str: Optional[str] = Query(None), # 'YYYY-MM'
    employee_id: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: Profile = Depends(get_current_user)
):
    """
    Returns cycle attendance records for Sir (or individual employee).
    - Employees: 21st of prev month to 20th of selected month (e.g. 21 Oct to 20 Nov)
    - Interns: 15th of prev month to 14th of selected month (e.g. 15 Oct to 14 Nov)
    """
    now = get_now_ist().date()
    if month_str:
        try:
            parts = month_str.split("-")
            year = int(parts[0])
            month = int(parts[1])
            start_date, end_date = get_cycle_bounds(staff_type, year, month)
        except Exception:
            start_date, end_date = get_active_cycle_for_today(staff_type, now)
    else:
        start_date, end_date = get_active_cycle_for_today(staff_type, now)

    query = db.query(Profile).filter(Profile.is_active == True, Profile.role != "admin")
    query = query.filter((Profile.joining_date <= end_date) | (Profile.joining_date == None))
    if current_user.role != "admin":
        query = query.filter(Profile.id == current_user.id)
    else:
        if employee_id:
            query = query.filter(Profile.id == employee_id)
        elif staff_type:
            target_type = staff_type.lower()
            if target_type == "intern":
                query = query.filter(Profile.employment_type == "intern")
            else:
                query = query.filter(
                    (Profile.employment_type == "employee") |
                    (Profile.employment_type == None) |
                    (Profile.employment_type == "job_holder")
                )

    employees = query.order_by(Profile.employee_id).all()
    staff_results = []
    for emp in employees:
        data = calculate_employee_cycle_data(db, emp, start_date, end_date)
        staff_results.append(data)

    return {
        "staff_type": staff_type,
        "cycle_start": start_date.isoformat(),
        "cycle_end": end_date.isoformat(),
        "cycle_label": f"{start_date.strftime('%d %b %Y')} to {end_date.strftime('%d %b %Y')}",
        "total_days": (end_date - start_date).days + 1,
        "staff": staff_results
    }

@router.get("/download/cycle-excel")
def download_cycle_excel(
    staff_type: str = Query("employee"),
    month_str: Optional[str] = Query(None),
    employee_id: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: Profile = Depends(get_current_user)
):
    """
    Downloads executive Excel sheet for the selected cycle.
    """
    now = get_now_ist().date()
    if month_str:
        try:
            parts = month_str.split("-")
            year = int(parts[0])
            month = int(parts[1])
            start_date, end_date = get_cycle_bounds(staff_type, year, month)
        except Exception:
            start_date, end_date = get_active_cycle_for_today(staff_type, now)
    else:
        start_date, end_date = get_active_cycle_for_today(staff_type, now)

    query = db.query(Profile).filter(Profile.is_active == True, Profile.role != "admin")
    query = query.filter((Profile.joining_date <= end_date) | (Profile.joining_date == None))
    if current_user.role != "admin":
        query = query.filter(Profile.id == current_user.id)
    else:
        if employee_id:
            query = query.filter(Profile.id == employee_id)
        elif staff_type:
            target_type = staff_type.lower()
            if target_type == "intern":
                query = query.filter(Profile.employment_type == "intern")
            else:
                query = query.filter(
                    (Profile.employment_type == "employee") |
                    (Profile.employment_type == None) |
                    (Profile.employment_type == "job_holder")
                )

    employees = query.order_by(Profile.employee_id).all()
    staff_results = []
    for emp in employees:
        data = calculate_employee_cycle_data(db, emp, start_date, end_date)
        staff_results.append(data)

    if employee_id and len(staff_results) == 1:
        emp_name_clean = staff_results[0]['full_name'].replace(' ', '_')
        code = staff_results[0]['employee_code']
        cycle_title = f"{staff_results[0]['full_name']} ({code}) Attendance ({start_date.strftime('%d %b')} - {end_date.strftime('%d %b %Y')})"
        filename = f"{emp_name_clean}_{code}_Attendance_{start_date.strftime('%Y%m%d')}_{end_date.strftime('%Y%m%d')}.xlsx"
    else:
        cycle_title = f"{staff_type.capitalize()} Attendance Report ({start_date.strftime('%d %b')} - {end_date.strftime('%d %b %Y')})"
        filename = f"MB_Solar_Hub_{staff_type.capitalize()}_Attendance_{start_date.strftime('%Y%m%d')}_{end_date.strftime('%Y%m%d')}.xlsx"

    stream = generate_cycle_attendance_excel(staff_results, cycle_title, start_date, end_date)

    return StreamingResponse(
        stream,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f"attachment; filename={filename}"}
    )


@router.post("/test-email")
def send_test_email(
    db: Session = Depends(get_db),
    current_user: Profile = Depends(require_admin)
):
    """Admin-only 1-click test email to verify Gmail SMTP configuration."""
    recipient = get_sir_email_recipient(db)
    subject = "[MB Solar Hub] Test Email — Gmail Notifications Active"
    body_html = """
<div style="font-family: Arial, sans-serif; max-width: 600px; margin: auto; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden;">
  <div style="background: #0f172a; color: #ffffff; padding: 16px 20px;">
    <h2 style="margin: 0; font-size: 16px;">MB Solar Hub — Test Email</h2>
  </div>
  <div style="padding: 20px; color: #1e293b; font-size: 14px; line-height: 1.6;">
    <p>Hello Admin,</p>
    <p>This is a 1-click test email from <strong>MB Solar Hub Attendance</strong>. Your Gmail notification module is configured and working properly.</p>
  </div>
</div>
"""
    success, error = send_email_with_attachments(recipient, subject, body_html)
    return {"success": success, "recipient": recipient, "error": error}
