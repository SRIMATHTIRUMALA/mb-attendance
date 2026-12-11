from fastapi import APIRouter, Depends, HTTPException, status, Query
from sqlalchemy.orm import Session
from typing import List, Optional
from datetime import date, datetime

from app.db.database import get_db
from app.core.security import get_current_user, require_admin
from app.models.profile import Profile, AppSettings
from app.models.attendance import AttendanceRecord
from app.schemas.attendance import (
    CheckInRequest,
    CheckOutRequest,
    GeofenceConfig,
    AttendanceResponse,
    TodayStatusResponse
)
from app.services.attendance_service import (
    process_check_in,
    process_check_out,
    get_employee_today_status,
    get_office_geofence
)
from app.services.email_service import send_late_arrival_alert
from app.services.schedule_service import IST
from app.services.cycle_service import get_cycle_year_month_for_date, get_cycle_bounds

router = APIRouter(prefix="/attendance", tags=["Attendance"])

@router.get("/today", response_model=TodayStatusResponse)
def get_today_status(
    db: Session = Depends(get_db),
    current_user: Profile = Depends(get_current_user)
):
    status_data = get_employee_today_status(db, current_user)
    return status_data

@router.post("/check-in", response_model=AttendanceResponse)
def check_in(
    payload: CheckInRequest = None,
    db: Session = Depends(get_db),
    current_user: Profile = Depends(get_current_user)
):
    ts = payload.timestamp if payload else None
    lat = payload.latitude if payload else None
    lng = payload.longitude if payload else None
    record = process_check_in(db, current_user, custom_time=ts, latitude=lat, longitude=lng)
    if record.status == "late" and record.check_in_time:
        cin_ist = (
            record.check_in_time.astimezone(IST)
            if record.check_in_time.tzinfo
            else record.check_in_time.replace(tzinfo=IST)
        )
        staff_type = current_user.employment_type or "employee"
        c_year, c_month = get_cycle_year_month_for_date(staff_type, record.work_date)
        cycle_start, cycle_end = get_cycle_bounds(staff_type, c_year, c_month)
        cycle_late_count = db.query(AttendanceRecord).filter(
            AttendanceRecord.employee_id == current_user.id,
            AttendanceRecord.work_date >= cycle_start,
            AttendanceRecord.work_date <= cycle_end,
            AttendanceRecord.status == "late"
        ).count()
        send_late_arrival_alert(
            db=db,
            employee=current_user,
            check_in_ist=cin_ist.strftime("%I:%M %p"),
            date_str=record.work_date.strftime("%d-%b-%Y"),
            cycle_late_count=cycle_late_count
        )
    return record

@router.post("/check-out", response_model=AttendanceResponse)
def check_out(
    payload: CheckOutRequest = None,
    db: Session = Depends(get_db),
    current_user: Profile = Depends(get_current_user)
):
    ts = payload.timestamp if payload else None
    lat = payload.latitude if payload else None
    lng = payload.longitude if payload else None
    record = process_check_out(db, current_user, custom_time=ts, latitude=lat, longitude=lng)
    return record

@router.get("/geofence", response_model=GeofenceConfig)
def read_geofence_settings(
    db: Session = Depends(get_db),
    current_user: Profile = Depends(get_current_user)
):
    return get_office_geofence(db)

@router.put("/geofence", response_model=GeofenceConfig)
def update_geofence_settings(
    payload: GeofenceConfig,
    db: Session = Depends(get_db),
    current_user: Profile = Depends(require_admin)
):
    val = {
        "enabled": payload.enabled,
        "latitude": payload.latitude,
        "longitude": payload.longitude,
        "radius_meters": max(50, min(2000, payload.radius_meters or 150)),
    }
    setting = db.query(AppSettings).filter(AppSettings.key == "office_geofence").first()
    if setting:
        setting.value = val
    else:
        db.add(AppSettings(
            key="office_geofence",
            value=val,
            description="Office GPS geofence coordinates and radius for attendance punch-in/out"
        ))
    db.commit()
    return val

@router.get("/history", response_model=List[AttendanceResponse])
def get_attendance_history(
    start_date: Optional[date] = Query(None),
    end_date: Optional[date] = Query(None),
    employee_id: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: Profile = Depends(get_current_user)
):
    query = db.query(AttendanceRecord)

    # Permission check: if employee_id specified and not current user, must be admin
    if employee_id:
        if current_user.role != "admin" and employee_id != current_user.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Access denied to view other employees' records."
            )
        query = query.filter(AttendanceRecord.employee_id == employee_id)
    else:
        # Default: if admin and no employee specified, show all; if employee, show only own
        if current_user.role != "admin":
            query = query.filter(AttendanceRecord.employee_id == current_user.id)

    if start_date:
        query = query.filter(AttendanceRecord.work_date >= start_date)
    if end_date:
        query = query.filter(AttendanceRecord.work_date <= end_date)

    records = query.order_by(AttendanceRecord.work_date.desc()).all()
    for r in records:
        if r.employee:
            r.employee_name = r.employee.full_name
            r.employee_code = r.employee.employee_id
            r.designation = r.employee.designation
        if r.status == "on_leave":
            r.late_minutes = 0
            r.check_in_time = None
            r.check_out_time = None
    return records

@router.delete("/{record_id}")
def delete_attendance_record(
    record_id: str,
    db: Session = Depends(get_db),
    current_user: Profile = Depends(require_admin)
):
    """Admin endpoint to permanently delete an attendance record (e.g. erroneous or test punch)"""
    rec = db.query(AttendanceRecord).filter(AttendanceRecord.id == record_id).first()
    if not rec:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Attendance record not found"
        )
    db.delete(rec)
    db.commit()
    return {"status": "success", "message": "Attendance record deleted successfully"}
