import re
from datetime import datetime, date, time
from typing import Optional, Tuple, Dict, Any, List
from zoneinfo import ZoneInfo
from sqlalchemy.orm import Session
from sqlalchemy import and_, or_

from app.models.schedule import Shift, EmployeeSchedule, ScheduleOverride, Holiday
from app.models.request import LeaveRequest
from app.models.profile import Profile
from app.core.config import settings

IST = ZoneInfo("Asia/Kolkata")

def get_now_ist() -> datetime:
    """Returns current server time converted to Asia/Kolkata timezone"""
    return datetime.now(IST)

def to_ist(dt: datetime) -> datetime:
    """Ensures datetime is localized to Asia/Kolkata"""
    if dt.tzinfo is None:
        return dt.replace(tzinfo=ZoneInfo("UTC")).astimezone(IST)
    return dt.astimezone(IST)

def get_employee_weekly_off_day(db: Session, employee_id: str, target_date: date) -> int:
    """
    Returns the weekly off day index (0=Mon...6=Sun, or -1 for Flexible/No Fixed Day)
    active for the employee on target_date.
    Defaults to -1 (Flexible / No Fixed Day) if no schedule record exists.
    """
    schedule = db.query(EmployeeSchedule).filter(
        EmployeeSchedule.employee_id == employee_id,
        EmployeeSchedule.effective_from <= target_date,
        or_(
            EmployeeSchedule.effective_to.is_(None),
            EmployeeSchedule.effective_to >= target_date
        )
    ).order_by(EmployeeSchedule.effective_from.desc()).first()

    if schedule:
        return schedule.weekly_off_day
    return -1 # Flexible (no fixed weekly off)

def check_day_status(db: Session, employee_id: str, target_date: date) -> Dict[str, Any]:
    """
    Determines if target_date is:
    - Official company holiday
    - Schedule override (swapped off or working on off)
    - Regular scheduled weekly off
    - Regular working day
    """
    # 1. Check official company holiday
    holiday = db.query(Holiday).filter(Holiday.holiday_date == target_date).first()
    if holiday:
        return {
            "is_working_day": False,
            "is_weekly_off": False,
            "is_holiday": True,
            "holiday_name": holiday.name,
            "reason": holiday.name
        }

    # 2. Check date-specific override
    override = db.query(ScheduleOverride).filter(
        ScheduleOverride.employee_id == employee_id,
        ScheduleOverride.override_date == target_date
    ).first()
    if override:
        return {
            "is_working_day": override.is_working_day,
            "is_weekly_off": not override.is_working_day,
            "is_holiday": False,
            "holiday_name": None,
            "reason": override.reason or ("Override: Working Day" if override.is_working_day else "Override: Weekly Off")
        }

    # 3. Check regular recurring weekly off (-1 means flexible / no fixed off)
    weekly_off_day = get_employee_weekly_off_day(db, employee_id, target_date)
    is_off = (weekly_off_day is not None and 0 <= weekly_off_day <= 6 and target_date.weekday() == weekly_off_day)

    return {
        "is_working_day": not is_off,
        "is_weekly_off": is_off,
        "is_holiday": False,
        "holiday_name": None,
        "reason": "Scheduled Weekly Off" if is_off else "Scheduled Working Day"
    }

def calculate_working_days(db: Session, employee_id: str, start_date: date, end_date: date) -> int:
    """
    Calculates actual scheduled working days between start_date and end_date (inclusive),
    taking into account the employee's specific weekly offs, overrides, and holidays.
    """
    from datetime import timedelta
    current = start_date
    working_days = 0
    while current <= end_date:
        status = check_day_status(db, employee_id, current)
        if status["is_working_day"]:
            working_days += 1
        current += timedelta(days=1)
    return working_days


def parse_permission_window(reason: Optional[str]) -> Tuple[Optional[str], Optional[str]]:
    """Extracts (HH:MM, HH:MM) from '[PERMISSION: HH:MM to HH:MM] ...'."""
    if not reason:
        return None, None
    m = re.search(r"\[PERMISSION:\s*(\d{2}:\d{2})\s+to\s+(\d{2}:\d{2})\]", reason)
    if m:
        return m.group(1), m.group(2)
    return None, None


def get_day_leave_context(
    db: Session,
    employee_id: str,
    target_date: date,
    day_info: Optional[Dict[str, Any]] = None
) -> Dict[str, Any]:
    """
    Returns approved leave / half-day / permission / weekly-off context for a given employee and date.
    Used to gate attendance punches and daily activity logging.
    """
    if day_info is None:
        day_info = check_day_status(db, employee_id, target_date)
    if day_info["is_holiday"]:
        return {
            "is_full_day_off": True,
            "off_kind": "holiday",
            "reason": day_info["holiday_name"] or "Company Holiday",
            "permission_start": None,
            "permission_end": None,
        }
    if day_info["is_weekly_off"]:
        return {
            "is_full_day_off": True,
            "off_kind": "weekly_off",
            "reason": day_info["reason"] or "Weekly Off",
            "permission_start": None,
            "permission_end": None,
        }

    approved_leave = db.query(LeaveRequest).filter(
        LeaveRequest.employee_id == employee_id,
        LeaveRequest.status == "approved",
        LeaveRequest.start_date <= target_date,
        LeaveRequest.end_date >= target_date
    ).order_by(LeaveRequest.created_at.desc()).first()

    if not approved_leave:
        return {
            "is_full_day_off": False,
            "off_kind": None,
            "reason": None,
            "permission_start": None,
            "permission_end": None,
        }

    ltype = (approved_leave.leave_type or "").lower()
    if "weekly_off" in ltype:
        return {
            "is_full_day_off": True,
            "off_kind": "weekly_off",
            "reason": approved_leave.reason,
            "permission_start": None,
            "permission_end": None,
        }
    if "permission" in ltype:
        p_start, p_end = parse_permission_window(approved_leave.reason)
        return {
            "is_full_day_off": False,
            "off_kind": "permission",
            "reason": approved_leave.reason,
            "permission_start": p_start,
            "permission_end": p_end,
        }
    if "half" in ltype:
        half_kind = "half_day_afternoon" if "afternoon" in ltype else "half_day_morning"
        return {
            "is_full_day_off": False,
            "off_kind": half_kind,
            "reason": approved_leave.reason,
            "permission_start": None,
            "permission_end": None,
        }
    return {
        "is_full_day_off": True,
        "off_kind": "full_day_leave",
        "reason": approved_leave.reason,
        "permission_start": None,
        "permission_end": None,
    }
