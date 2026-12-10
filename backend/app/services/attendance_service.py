import math
from datetime import datetime, date, time, timedelta
from typing import Optional, Dict, Any, Tuple
from decimal import Decimal
from zoneinfo import ZoneInfo
from fastapi import HTTPException, status
from sqlalchemy.orm import Session
from sqlalchemy import and_

from app.models.attendance import AttendanceRecord, LunchRecord
from app.models.request import CorrectionRequest
from app.models.profile import Profile, AppSettings
from app.services.schedule_service import get_now_ist, to_ist, check_day_status, get_day_leave_context, IST
from app.services.cycle_service import get_cycle_year_month_for_date, calculate_weekly_off_balance
from app.core.config import settings


def _haversine_meters(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Returns great-circle distance in meters between two GPS coordinates."""
    r = 6371000.0
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lon2 - lon1)
    a = math.sin(dphi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2) ** 2
    return 2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def get_office_geofence(db: Session) -> Dict[str, Any]:
    setting = db.query(AppSettings).filter(AppSettings.key == "office_geofence").first()
    if setting and isinstance(setting.value, dict):
        return {
            "enabled": bool(setting.value.get("enabled", False)),
            "latitude": setting.value.get("latitude"),
            "longitude": setting.value.get("longitude"),
            "radius_meters": int(setting.value.get("radius_meters", 150) or 150),
        }
    return {"enabled": False, "latitude": None, "longitude": None, "radius_meters": 150}


def validate_office_location(
    db: Session,
    latitude: Optional[float],
    longitude: Optional[float]
) -> None:
    cfg = get_office_geofence(db)
    if not cfg["enabled"] or cfg["latitude"] is None or cfg["longitude"] is None:
        return
    if latitude is None or longitude is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Location access is required to punch at MB Solar Hub Office. Please allow Location in your browser."
        )
    dist = _haversine_meters(latitude, longitude, float(cfg["latitude"]), float(cfg["longitude"]))
    radius = cfg["radius_meters"]
    if dist > radius:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"You are {int(dist)}m away from MB Solar Hub Office (allowed within {radius}m). Punching from home is blocked."
        )


def process_check_in(
    db: Session,
    employee: Profile,
    custom_time: Optional[datetime] = None,
    latitude: Optional[float] = None,
    longitude: Optional[float] = None
) -> AttendanceRecord:
    """
    Handles employee check-in according to MB Solar Hub business rules.
    - Window opens at 8:45 AM IST (available all day after 8:45 AM)
    - 8:45 AM - 9:00 AM: On time
    - After 9:00 AM: Late (late_minutes tracked from 9:00 AM)
    """
    now = custom_time if custom_time else get_now_ist()
    if now.tzinfo is None:
        now = now.replace(tzinfo=IST)
    else:
        now = now.astimezone(IST)

    today = now.date()

    # 1. Prevent duplicate check-in
    existing = db.query(AttendanceRecord).filter(
        AttendanceRecord.employee_id == employee.id,
        AttendanceRecord.work_date == today
    ).first()

    if existing and existing.check_in_time is not None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"You have already checked in today at {existing.check_in_time.astimezone(IST).strftime('%I:%M %p')}."
        )

    # 1b. Check Office GPS Geofence (when enabled and not a mocked test timestamp)
    if custom_time is None:
        validate_office_location(db, latitude, longitude)

    # 1c. Check approved leave / weekly-off / half-day rules
    day_ctx = get_day_leave_context(db, employee.id, today)
    if day_ctx["is_full_day_off"]:
        label = (day_ctx["off_kind"] or "leave").replace("_", " ").title()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Check-in is disabled today ({label})."
        )

    # 2. Check time window
    time_val = now.time()
    is_morning_half_off = (day_ctx["off_kind"] == "half_day_morning")
    window_open = time(13, 0) if is_morning_half_off else time(8, 45)
    work_start = time(13, 30) if is_morning_half_off else time(9, 0)

    # If testing mode is active and this is a live user action (custom_time is None), allow anytime!
    if not (custom_time is None and settings.TEST_MODE_OPEN_WINDOWS):
        if time_val < window_open:
            if is_morning_half_off:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Morning Half-Day Leave is approved. Afternoon check-in opens at 1:00 PM IST."
                )
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Check-in window opens at 8:45 AM IST. Current time is {time_val.strftime('%I:%M %p')}."
            )

    # 3. Calculate punctuality
    late_minutes = 0
    attendance_status = "half_day" if day_ctx["off_kind"] in ["half_day_morning", "half_day_afternoon"] else "present"

    if time_val > work_start:
        attendance_status = "late"
        today_work_start = datetime.combine(today, work_start).replace(tzinfo=IST)
        diff = now - today_work_start
        late_minutes = max(0, int(diff.total_seconds() // 60))

    # 4. Create or update record
    if not existing:
        record = AttendanceRecord(
            employee_id=employee.id,
            work_date=today,
            check_in_time=now,
            status=attendance_status,
            late_minutes=late_minutes,
            check_in_mode="normal"
        )
        db.add(record)
    else:
        existing.check_in_time = now
        existing.status = attendance_status
        existing.late_minutes = late_minutes
        existing.check_in_mode = "normal"
        record = existing

    db.commit()
    db.refresh(record)
    return record

def process_check_out(
    db: Session,
    employee: Profile,
    custom_time: Optional[datetime] = None,
    latitude: Optional[float] = None,
    longitude: Optional[float] = None
) -> AttendanceRecord:
    """
    Handles employee checkout according to MB Solar Hub business rules:
    - Opens at 6:00 PM IST
    - Closes at 7:00 PM IST
    - Before 6:00 PM: Blocked
    - After 7:00 PM: Blocked, correction request required
    """
    now = custom_time if custom_time else get_now_ist()
    if now.tzinfo is None:
        now = now.replace(tzinfo=IST)
    else:
        now = now.astimezone(IST)

    today = now.date()

    record = db.query(AttendanceRecord).filter(
        AttendanceRecord.employee_id == employee.id,
        AttendanceRecord.work_date == today
    ).first()

    if not record or not record.check_in_time:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You have not checked in today. Please check in first or submit an attendance request."
        )

    if record.check_out_time is not None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"You have already checked out today at {record.check_out_time.astimezone(IST).strftime('%I:%M %p')}."
        )

    if custom_time is None:
        validate_office_location(db, latitude, longitude)

    day_ctx = get_day_leave_context(db, employee.id, today)
    time_val = now.time()
    window_open = time(13, 15) if day_ctx["off_kind"] == "half_day_afternoon" else time(18, 0)
    window_close = time(19, 0)

    # If testing mode is active and this is a live user action (custom_time is None), allow anytime!
    if not (custom_time is None and settings.TEST_MODE_OPEN_WINDOWS):
        if time_val < window_open:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Check-out window opens at 6:00 PM IST. Current time is {time_val.strftime('%I:%M %p')}."
            )

        if time_val > window_close:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Normal check-out window closed at 7:00 PM IST. Please submit a Checkout Correction Request."
            )

    # Calculate working hours
    check_in_dt = record.check_in_time
    if check_in_dt.tzinfo is None:
        check_in_dt = check_in_dt.replace(tzinfo=IST)
    else:
        check_in_dt = check_in_dt.astimezone(IST)

    total_seconds = (now - check_in_dt).total_seconds()
    hours = Decimal(str(round(total_seconds / 3600.0, 2)))

    record.check_out_time = now
    record.work_hours = hours
    record.check_out_mode = "normal"

    db.commit()
    db.refresh(record)
    return record

def process_lunch_out(
    db: Session,
    employee: Profile,
    notes: Optional[str] = None,
    custom_time: Optional[datetime] = None
) -> LunchRecord:
    """
    Lunch Out: for employees physically leaving the office for lunch.
    Validates check-in exists and no open lunch record.
    """
    now = custom_time if custom_time else get_now_ist()
    if now.tzinfo is None:
        now = now.replace(tzinfo=IST)
    else:
        now = now.astimezone(IST)

    today = now.date()

    attendance = db.query(AttendanceRecord).filter(
        AttendanceRecord.employee_id == employee.id,
        AttendanceRecord.work_date == today
    ).first()

    if not attendance or not attendance.check_in_time:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot record lunch exit without active check-in."
        )

    if attendance.check_out_time is not None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot record lunch after checking out for the day."
        )

    # Check for existing open lunch
    open_lunch = db.query(LunchRecord).filter(
        LunchRecord.attendance_id == attendance.id,
        LunchRecord.lunch_in_time.is_(None)
    ).first()

    if open_lunch:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You are currently marked as out for lunch. Please punch Lunch In upon return."
        )

    lunch = LunchRecord(
        attendance_id=attendance.id,
        employee_id=employee.id,
        work_date=today,
        lunch_out_time=now,
        notes=notes
    )
    db.add(lunch)
    db.commit()
    db.refresh(lunch)
    return lunch

def process_lunch_in(
    db: Session,
    employee: Profile,
    custom_time: Optional[datetime] = None
) -> LunchRecord:
    """
    Lunch In: marks return from lunch.
    - If return is after 2:00 PM IST (14:00), calculates late return minutes.
      E.g., return at 2:15 PM = 15 late minutes.
    - Prevents lunch in without lunch out.
    """
    now = custom_time if custom_time else get_now_ist()
    if now.tzinfo is None:
        now = now.replace(tzinfo=IST)
    else:
        now = now.astimezone(IST)

    today = now.date()

    attendance = db.query(AttendanceRecord).filter(
        AttendanceRecord.employee_id == employee.id,
        AttendanceRecord.work_date == today
    ).first()

    if not attendance:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No attendance record found for today."
        )

    open_lunch = db.query(LunchRecord).filter(
        LunchRecord.attendance_id == attendance.id,
        LunchRecord.lunch_in_time.is_(None)
    ).first()

    if not open_lunch:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No active Lunch Out record found. You must punch Lunch Out before Lunch In."
        )

    # Calculate duration
    out_time = open_lunch.lunch_out_time
    if out_time.tzinfo is None:
        out_time = out_time.replace(tzinfo=IST)
    else:
        out_time = out_time.astimezone(IST)

    duration = int((now - out_time).total_seconds() // 60)

    # Check late return: lunch ends at 2:00 PM (14:00 IST)
    lunch_end = datetime.combine(today, time(14, 0)).replace(tzinfo=IST)
    late_minutes = 0
    if now > lunch_end:
        late_minutes = int((now - lunch_end).total_seconds() // 60)

    open_lunch.lunch_in_time = now
    open_lunch.duration_minutes = max(0, duration)
    open_lunch.late_minutes = max(0, late_minutes)
    open_lunch.missing_lunch_in = False

    db.commit()
    db.refresh(open_lunch)
    return open_lunch

def get_employee_today_status(db: Session, employee: Profile) -> Dict[str, Any]:
    """Returns today's current live attendance state and available actions"""
    now = get_now_ist()
    today = now.date()
    time_val = now.time()

    day_info = check_day_status(db, employee.id, today)
    day_ctx = get_day_leave_context(db, employee.id, today, day_info=day_info)

    record = db.query(AttendanceRecord).filter(
        AttendanceRecord.employee_id == employee.id,
        AttendanceRecord.work_date == today
    ).first()

    current_state = "not_checked_in"
    can_check_in = False
    can_check_out = False
    can_lunch_out = False
    can_lunch_in = False

    # Check-in is open anytime from 08:45 AM IST onwards (or 1:00 PM if morning half-day leave)
    # Disabled completely on full-day leave / weekly off / holiday
    if day_ctx["is_full_day_off"]:
        is_in_checkin_window = False
    elif day_ctx["off_kind"] == "half_day_morning":
        is_in_checkin_window = (time_val >= time(13, 0)) or bool(settings.TEST_MODE_OPEN_WINDOWS)
    else:
        is_in_checkin_window = (time_val >= time(8, 45)) or bool(settings.TEST_MODE_OPEN_WINDOWS)

    # Check-out window is 18:00 to 19:00 (or 13:15 to 19:00 on afternoon half-day leave)
    checkout_open = time(13, 15) if day_ctx["off_kind"] == "half_day_afternoon" else time(18, 0)
    is_in_checkout_window = (checkout_open <= time_val <= time(19, 0)) or bool(settings.TEST_MODE_OPEN_WINDOWS)

    if not record or not record.check_in_time:
        current_state = "not_checked_in"
        can_check_in = is_in_checkin_window
    elif record.check_out_time is not None:
        current_state = "checked_out"
    else:
        # Checked in and not checked out
        # Check lunch status
        open_lunch = db.query(LunchRecord).filter(
            LunchRecord.attendance_id == record.id,
            LunchRecord.lunch_in_time.is_(None)
        ).first()

        if open_lunch:
            current_state = "on_lunch"
            can_lunch_in = True
        else:
            current_state = "checked_in"
            can_lunch_out = True
            can_check_out = is_in_checkout_window

    unresolved = db.query(CorrectionRequest).filter(
        CorrectionRequest.employee_id == employee.id,
        CorrectionRequest.target_date == today,
        CorrectionRequest.status == "pending"
    ).count()
    has_unresolved_correction = (unresolved > 0)

    geofence_cfg = get_office_geofence(db)
    staff_type = employee.employment_type or "employee"
    c_year, c_month = get_cycle_year_month_for_date(staff_type, today)
    wo_balance = calculate_weekly_off_balance(db, employee, c_year, c_month)

    return {
        "work_date": today,
        "is_scheduled_work_day": day_info["is_working_day"],
        "is_weekly_off": day_info["is_weekly_off"],
        "is_holiday": day_info["is_holiday"],
        "holiday_name": day_info["holiday_name"],
        "attendance": record,
        "current_state": current_state,
        "can_check_in": can_check_in,
        "can_check_out": can_check_out,
        "can_lunch_out": can_lunch_out,
        "can_lunch_in": can_lunch_in,
        "server_time_ist": now.strftime("%Y-%m-%d %I:%M:%S %p %Z"),
        "has_unresolved_correction": has_unresolved_correction,
        "testing_mode": settings.TEST_MODE_OPEN_WINDOWS,
        "geofence_enabled": bool(geofence_cfg["enabled"] and geofence_cfg["latitude"] is not None),
        "day_leave_context": day_ctx,
        "weekly_off_balance": wo_balance
    }
