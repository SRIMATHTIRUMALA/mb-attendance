from fastapi import APIRouter, Depends, HTTPException, status, Query
from sqlalchemy.orm import Session
from typing import List, Optional, Dict, Any
from datetime import date, datetime, time, timedelta
from decimal import Decimal

from app.db.database import get_db
from app.core.security import get_current_user, require_admin
from app.models.profile import Profile
from app.models.request import LeaveRequest, CorrectionRequest
from app.models.attendance import AttendanceRecord, LunchRecord
from app.models.schedule import ScheduleOverride
from app.schemas.request import (
    LeaveRequestCreate,
    CorrectionRequestCreate,
    RequestReview,
    LeaveRequestResponse,
    CorrectionRequestResponse
)
from app.services.schedule_service import get_now_ist, IST
from app.services.cycle_service import get_cycle_year_month_for_date, calculate_weekly_off_balance
from app.services.email_service import send_new_request_alert, send_request_status_email

router = APIRouter(prefix="/requests", tags=["Requests & Approvals"])


def _expire_stale_pending_requests(db: Session) -> None:
    """Auto-expires pending leave/permission/off requests whose requested date has passed."""
    today_ist = get_now_ist().date()
    stale_leaves = db.query(LeaveRequest).filter(
        LeaveRequest.status == "pending",
        LeaveRequest.end_date < today_ist
    ).all()
    stale_corrs = db.query(CorrectionRequest).filter(
        CorrectionRequest.status == "pending",
        CorrectionRequest.target_date < today_ist - timedelta(days=2)
    ).all()

    changed = False
    for lv in stale_leaves:
        lv.status = "expired"
        if not lv.review_notes:
            lv.review_notes = "Expired (requested date passed without Admin review)"
        changed = True
    for cr in stale_corrs:
        cr.status = "expired"
        if not cr.review_notes:
            cr.review_notes = "Expired (grace period passed without Admin review)"
        changed = True

    if changed:
        db.commit()


@router.get("/leave", response_model=List[LeaveRequestResponse])
def list_leave_requests(
    status_filter: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: Profile = Depends(get_current_user)
):
    _expire_stale_pending_requests(db)
    query = db.query(LeaveRequest)
    if current_user.role != "admin":
        query = query.filter(LeaveRequest.employee_id == current_user.id)
    if status_filter:
        query = query.filter(LeaveRequest.status == status_filter)

    items = query.order_by(LeaveRequest.created_at.desc()).all()
    res = []
    for item in items:
        emp = db.query(Profile).filter(Profile.id == item.employee_id).first()
        res.append(LeaveRequestResponse(
            id=item.id,
            employee_id=item.employee_id,
            employee_name=emp.full_name if emp else None,
            leave_type=item.leave_type,
            start_date=item.start_date,
            end_date=item.end_date,
            reason=item.reason,
            status=item.status,
            reviewed_by=item.reviewed_by,
            review_notes=item.review_notes,
            reviewed_at=item.reviewed_at,
            created_at=item.created_at
        ))
    return res

@router.get("/weekly-off-balance")
def get_weekly_off_balance_endpoint(
    target_date: Optional[date] = Query(None),
    employee_id: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: Profile = Depends(get_current_user)
):
    """Returns Weekly Off earned, carry-forward, used, and remaining balance for the cycle containing target_date."""
    target_emp = current_user
    if employee_id and employee_id != current_user.id:
        if current_user.role != "admin":
            raise HTTPException(status_code=403, detail="Access denied")
        target_emp = db.query(Profile).filter(Profile.id == employee_id).first()
        if not target_emp:
            raise HTTPException(status_code=404, detail="Employee not found")

    ref_date = target_date or get_now_ist().date()
    staff_type = target_emp.employment_type or "employee"
    c_year, c_month = get_cycle_year_month_for_date(staff_type, ref_date)
    return calculate_weekly_off_balance(db, target_emp, c_year, c_month)


@router.post("/leave", response_model=LeaveRequestResponse)
def create_leave_request(
    payload: LeaveRequestCreate,
    db: Session = Depends(get_db),
    current_user: Profile = Depends(get_current_user)
):
    ltype = (payload.leave_type or "").lower()
    is_weekly_off = "weekly_off" in ltype

    if is_weekly_off:
        today_ist = get_now_ist().date()
        target_d = payload.start_date
        if payload.end_date != payload.start_date:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Weekly Off can only be selected for 1 day at a time."
            )
        if target_d < today_ist:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Weekly Off cannot be selected for a past date. Please pick today or an upcoming date."
            )

        # 1. Check 1-per-week (Mon-Sun) rule
        week_start = target_d - timedelta(days=target_d.weekday())
        week_end = week_start + timedelta(days=6)
        existing_wo_leaves = db.query(LeaveRequest).filter(
            LeaveRequest.employee_id == current_user.id,
            LeaveRequest.status.in_(["approved", "pending"]),
            LeaveRequest.start_date <= week_end,
            LeaveRequest.end_date >= week_start
        ).all()
        has_wo_in_week = any("weekly_off" in (x.leave_type or "").lower() for x in existing_wo_leaves)
        has_ov_in_week = db.query(ScheduleOverride).filter(
            ScheduleOverride.employee_id == current_user.id,
            ScheduleOverride.is_working_day.is_(False),
            ScheduleOverride.override_date >= week_start,
            ScheduleOverride.override_date <= week_end
        ).first() is not None
        has_att_wo_in_week = db.query(AttendanceRecord).filter(
            AttendanceRecord.employee_id == current_user.id,
            AttendanceRecord.status == "weekly_off",
            AttendanceRecord.work_date >= week_start,
            AttendanceRecord.work_date <= week_end
        ).first() is not None

        if has_wo_in_week or has_ov_in_week or has_att_wo_in_week:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Only 1 Weekly Off is allowed per week (Mon–Sun). For another day off this week, please apply for Leave / Half-Day / Permission for Admin approval."
            )

        # 2. Check Weekly Off remaining balance in target cycle
        staff_type = current_user.employment_type or "employee"
        c_year, c_month = get_cycle_year_month_for_date(staff_type, target_d)
        bal = calculate_weekly_off_balance(db, current_user, c_year, c_month, include_pending=True)
        if bal["remaining"] <= 0:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="No Weekly Off balance remaining. Please submit a Full Day Leave request instead."
            )

        # 3. Auto-approve immediately & mark Weekly Off on schedule + attendance
        leave = LeaveRequest(
            employee_id=current_user.id,
            leave_type=payload.leave_type,
            start_date=target_d,
            end_date=target_d,
            reason=(payload.reason or "Weekly Off").strip(),
            status="approved",
            review_notes="Auto-approved (Weekly Off balance used)",
            reviewed_at=datetime.utcnow()
        )
        db.add(leave)

        rec = db.query(AttendanceRecord).filter(
            AttendanceRecord.employee_id == current_user.id,
            AttendanceRecord.work_date == target_d
        ).first()
        if not rec:
            db.add(AttendanceRecord(
                employee_id=current_user.id,
                work_date=target_d,
                status="weekly_off",
                check_in_mode="weekly_off_approved",
                late_minutes=0
            ))
        elif rec.check_in_time is None:
            rec.status = "weekly_off"
            rec.check_in_mode = "weekly_off_approved"

        existing_ov = db.query(ScheduleOverride).filter(
            ScheduleOverride.employee_id == current_user.id,
            ScheduleOverride.override_date == target_d
        ).first()
        if existing_ov:
            existing_ov.is_working_day = False
            existing_ov.reason = leave.reason or "Weekly Off"
        else:
            db.add(ScheduleOverride(
                employee_id=current_user.id,
                override_date=target_d,
                is_working_day=False,
                reason=leave.reason or "Weekly Off"
            ))

        db.commit()
        db.refresh(leave)
        return LeaveRequestResponse(
            id=leave.id,
            employee_id=leave.employee_id,
            employee_name=current_user.full_name,
            leave_type=leave.leave_type,
            start_date=leave.start_date,
            end_date=leave.end_date,
            reason=leave.reason,
            status=leave.status,
            review_notes=leave.review_notes,
            reviewed_at=leave.reviewed_at,
            created_at=leave.created_at
        )

    leave = LeaveRequest(
        employee_id=current_user.id,
        leave_type=payload.leave_type,
        start_date=payload.start_date,
        end_date=payload.end_date,
        reason=payload.reason.strip(),
        status="pending"
    )
    db.add(leave)
    db.commit()
    db.refresh(leave)

    date_range = (
        f"{leave.start_date.strftime('%d-%b-%Y')}"
        if leave.start_date == leave.end_date
        else f"{leave.start_date.strftime('%d-%b-%Y')} to {leave.end_date.strftime('%d-%b-%Y')}"
    )
    send_new_request_alert(
        db=db,
        employee=current_user,
        request_type=leave.leave_type or "Leave",
        date_or_time=date_range,
        reason=leave.reason
    )

    return LeaveRequestResponse(
        id=leave.id,
        employee_id=leave.employee_id,
        employee_name=current_user.full_name,
        leave_type=leave.leave_type,
        start_date=leave.start_date,
        end_date=leave.end_date,
        reason=leave.reason,
        status=leave.status,
        created_at=leave.created_at
    )

@router.get("/corrections", response_model=List[CorrectionRequestResponse])
def list_correction_requests(
    status_filter: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: Profile = Depends(get_current_user)
):
    _expire_stale_pending_requests(db)
    query = db.query(CorrectionRequest)
    if current_user.role != "admin":
        query = query.filter(CorrectionRequest.employee_id == current_user.id)
    if status_filter:
        query = query.filter(CorrectionRequest.status == status_filter)

    items = query.order_by(CorrectionRequest.created_at.desc()).all()
    res = []
    for item in items:
        emp = db.query(Profile).filter(Profile.id == item.employee_id).first()
        res.append(CorrectionRequestResponse(
            id=item.id,
            employee_id=item.employee_id,
            employee_name=emp.full_name if emp else None,
            attendance_id=item.attendance_id,
            request_type=item.request_type,
            target_date=item.target_date,
            requested_time=item.requested_time,
            requested_off_day=item.requested_off_day,
            reason=item.reason,
            status=item.status,
            reviewed_by=item.reviewed_by,
            review_notes=item.review_notes,
            reviewed_at=item.reviewed_at,
            created_at=item.created_at
        ))
    return res

@router.post("/corrections", response_model=CorrectionRequestResponse)
def create_correction_request(
    payload: CorrectionRequestCreate,
    db: Session = Depends(get_db),
    current_user: Profile = Depends(get_current_user)
):
    # Check for existing attendance record if any
    att = db.query(AttendanceRecord).filter(
        AttendanceRecord.employee_id == current_user.id,
        AttendanceRecord.work_date == payload.target_date
    ).first()

    req = CorrectionRequest(
        employee_id=current_user.id,
        attendance_id=att.id if att else None,
        request_type=payload.request_type,
        target_date=payload.target_date,
        requested_time=payload.requested_time,
        requested_off_day=payload.requested_off_day,
        reason=payload.reason.strip(),
        status="pending"
    )
    db.add(req)
    db.commit()
    db.refresh(req)

    time_part = ""
    if req.requested_time:
        rt = req.requested_time.astimezone(IST) if req.requested_time.tzinfo else req.requested_time
        time_part = f" ({rt.strftime('%I:%M %p')})"
    send_new_request_alert(
        db=db,
        employee=current_user,
        request_type=f"Correction ({req.request_type})",
        date_or_time=f"{req.target_date.strftime('%d-%b-%Y')}{time_part}",
        reason=req.reason
    )

    return CorrectionRequestResponse(
        id=req.id,
        employee_id=req.employee_id,
        employee_name=current_user.full_name,
        attendance_id=req.attendance_id,
        request_type=req.request_type,
        target_date=req.target_date,
        requested_time=req.requested_time,
        requested_off_day=req.requested_off_day,
        reason=req.reason,
        status=req.status,
        created_at=req.created_at
    )

@router.patch("/leave/{id}/review")
def review_leave_request(
    id: str,
    payload: RequestReview,
    db: Session = Depends(get_db),
    current_user: Profile = Depends(require_admin)
):
    _expire_stale_pending_requests(db)
    leave = db.query(LeaveRequest).filter(LeaveRequest.id == id).first()
    if not leave:
        raise HTTPException(status_code=404, detail="Leave request not found")
    if leave.status == "expired":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This request has expired because the requested date has already passed."
        )

    leave.status = payload.status
    leave.review_notes = payload.review_notes
    leave.reviewed_by = current_user.id
    leave.reviewed_at = datetime.utcnow()

    # When approved, automatically create / update attendance record
    if payload.status == "approved":
        curr = leave.start_date
        while curr <= leave.end_date:
            rec = db.query(AttendanceRecord).filter(
                AttendanceRecord.employee_id == leave.employee_id,
                AttendanceRecord.work_date == curr
            ).first()

            ltype = (leave.leave_type or "").lower()
            if "weekly_off" in ltype:
                att_status = "weekly_off"
                mode = "weekly_off_approved"
                existing_ov = db.query(ScheduleOverride).filter(
                    ScheduleOverride.employee_id == leave.employee_id,
                    ScheduleOverride.override_date == curr
                ).first()
                if existing_ov:
                    existing_ov.is_working_day = False
                    existing_ov.reason = leave.reason or "Approved Weekly Off"
                else:
                    db.add(ScheduleOverride(
                        employee_id=leave.employee_id,
                        override_date=curr,
                        is_working_day=False,
                        reason=leave.reason or "Approved Weekly Off",
                        created_by=current_user.id
                    ))
            elif "half" in ltype:
                att_status = "half_day"
                mode = "half_day_approved"
            elif "permission" in ltype:
                # Permission (1-2h) is a short break on a working day; do NOT pre-mark the day as 'present' before punch-in
                curr += timedelta(days=1)
                continue
            else:
                att_status = "on_leave"
                mode = "leave_approved"

            if not rec:
                rec = AttendanceRecord(
                    employee_id=leave.employee_id,
                    work_date=curr,
                    status=att_status,
                    check_in_mode=mode,
                    late_minutes=0
                )
                db.add(rec)
            else:
                rec.status = att_status
                rec.check_in_mode = mode
                if att_status == "on_leave":
                    rec.late_minutes = 0
                    rec.check_in_time = None
                    rec.check_out_time = None

            curr += timedelta(days=1)

    db.commit()
    emp = db.query(Profile).filter(Profile.id == leave.employee_id).first()
    date_range = (
        f"{leave.start_date.strftime('%d-%b-%Y')}"
        if leave.start_date == leave.end_date
        else f"{leave.start_date.strftime('%d-%b-%Y')} to {leave.end_date.strftime('%d-%b-%Y')}"
    )
    send_request_status_email(
        employee=emp,
        request_type=leave.leave_type or "Leave",
        date_or_time=date_range,
        status_label=leave.status,
        admin_comment=leave.review_notes
    )
    return {"status": "success", "request_status": leave.status}

@router.delete("/leave/{id}")
def delete_leave_request(
    id: str,
    db: Session = Depends(get_db),
    current_user: Profile = Depends(get_current_user)
):
    """Admin or employee who created the request can delete it"""
    leave = db.query(LeaveRequest).filter(LeaveRequest.id == id).first()
    if not leave:
        raise HTTPException(status_code=404, detail="Leave request not found")
    if current_user.role != "admin" and leave.employee_id != current_user.id:
        raise HTTPException(status_code=403, detail="Not authorized to delete this leave request")
    if (
        current_user.role != "admin"
        and "weekly_off" in (leave.leave_type or "").lower()
        and leave.status == "approved"
        and leave.start_date < get_now_ist().date()
    ):
        raise HTTPException(
            status_code=400,
            detail="Past Weekly Offs cannot be cancelled by employees. Contact Admin if a change is needed."
        )

    # Clean up any auto-created attendance / schedule override records from this leave
    if leave.status == "approved":
        curr = leave.start_date
        while curr <= leave.end_date:
            rec = db.query(AttendanceRecord).filter(
                AttendanceRecord.employee_id == leave.employee_id,
                AttendanceRecord.work_date == curr,
                AttendanceRecord.check_in_time.is_(None),
                AttendanceRecord.check_in_mode.in_([
                    "leave_approved",
                    "half_day_approved",
                    "permission_approved",
                    "weekly_off_approved",
                ])
            ).first()
            if rec:
                db.delete(rec)
            if "weekly_off" in (leave.leave_type or "").lower():
                ov = db.query(ScheduleOverride).filter(
                    ScheduleOverride.employee_id == leave.employee_id,
                    ScheduleOverride.override_date == curr,
                    ScheduleOverride.is_working_day.is_(False)
                ).first()
                if ov:
                    db.delete(ov)
            curr += timedelta(days=1)

    db.delete(leave)
    db.commit()
    return {"status": "success", "message": "Leave request deleted successfully"}

@router.patch("/corrections/{id}/review")
def review_correction_request(
    id: str,
    payload: RequestReview,
    db: Session = Depends(get_db),
    current_user: Profile = Depends(require_admin)
):
    _expire_stale_pending_requests(db)
    req = db.query(CorrectionRequest).filter(CorrectionRequest.id == id).first()
    if not req:
        raise HTTPException(status_code=404, detail="Correction request not found")
    if req.status == "expired":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This correction request has expired."
        )

    req.status = payload.status
    req.review_notes = payload.review_notes
    req.reviewed_by = current_user.id
    req.reviewed_at = datetime.utcnow()

    # If approved, apply the correction to attendance!
    if payload.status == "approved":
        rec = db.query(AttendanceRecord).filter(
            AttendanceRecord.employee_id == req.employee_id,
            AttendanceRecord.work_date == req.target_date
        ).first()

        # Ensure req_time is properly localized to Asia/Kolkata (IST)
        if req.requested_time:
            if req.requested_time.tzinfo is None:
                req_time = req.requested_time.replace(tzinfo=IST)
            else:
                req_time = req.requested_time.astimezone(IST)
        else:
            req_time = datetime.combine(req.target_date, time(9, 0)).replace(tzinfo=IST)

        if req.request_type == "check_in":
            # Calculate punctuality against standard 9:00 AM IST office timing
            work_start = time(9, 0)
            req_time_val = req_time.time()
            if req_time_val > work_start:
                today_start = datetime.combine(req.target_date, work_start).replace(tzinfo=IST)
                diff = req_time - today_start
                late_min = max(0, int(diff.total_seconds() // 60))
                att_status = "late"
            else:
                late_min = 0
                att_status = "present"

            if not rec:
                rec = AttendanceRecord(
                    employee_id=req.employee_id,
                    work_date=req.target_date,
                    check_in_time=req_time,
                    status=att_status,
                    late_minutes=late_min,
                    check_in_mode="correction_approved"
                )
                db.add(rec)
            else:
                rec.check_in_time = req_time
                rec.status = att_status
                rec.late_minutes = late_min
                rec.check_in_mode = "correction_approved"
        elif req.request_type == "check_out":
            if rec:
                rec.check_out_time = req_time
                rec.check_out_mode = "correction_approved"
                if rec.check_in_time:
                    cin = rec.check_in_time.astimezone(IST) if rec.check_in_time.tzinfo else rec.check_in_time.replace(tzinfo=IST)
                    diff_hours = (req_time - cin).total_seconds() / 3600.0
                    rec.work_hours = Decimal(str(round(max(0.0, diff_hours), 2)))
        elif req.request_type == "schedule_change" and req.requested_off_day is not None:
            # Add schedule override for date
            override = ScheduleOverride(
                employee_id=req.employee_id,
                override_date=req.target_date,
                is_working_day=False,
                reason=f"Approved correction: {req.reason}",
                approved_by=current_user.id
            )
            db.add(override)

    db.commit()
    emp = db.query(Profile).filter(Profile.id == req.employee_id).first()
    send_request_status_email(
        employee=emp,
        request_type=f"Correction ({req.request_type})",
        date_or_time=req.target_date.strftime("%d-%b-%Y"),
        status_label=req.status,
        admin_comment=req.review_notes
    )
    return {"status": "success", "request_status": req.status}

@router.delete("/corrections/{request_id}")
def delete_correction_request(
    request_id: str,
    db: Session = Depends(get_db),
    current_user: Profile = Depends(get_current_user)
):
    """Admin or employee who created the request can delete it"""
    req = db.query(CorrectionRequest).filter(CorrectionRequest.id == request_id).first()
    if not req:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Correction request not found"
        )
    if current_user.role != "admin" and req.employee_id != current_user.id:
        raise HTTPException(status_code=403, detail="Not authorized to delete this correction request")
    db.delete(req)
    db.commit()
    return {"status": "success", "message": "Correction request deleted successfully"}
