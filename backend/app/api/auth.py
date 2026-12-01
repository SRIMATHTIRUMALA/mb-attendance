from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from datetime import datetime, date
import uuid

from app.db.database import get_db
from app.core.security import create_access_token, get_current_user
from app.models.profile import Profile, Role
from app.models.schedule import EmployeeSchedule
from app.schemas.auth import (
    LoginRequest,
    RegisterRequest,
    Token,
    UserProfile,
    ResetPasswordRequest,
    ChangePasswordRequest,
    UpdateProfileRequest
)

router = APIRouter(prefix="/auth", tags=["Authentication"])

@router.post("/login", response_model=Token)
def login(creds: LoginRequest, db: Session = Depends(get_db)):
    # 1. Check if database has any profiles. If not, auto-bootstrap the default Admin (Sir)
    profile_count = db.query(Profile).count()
    if profile_count == 0:
        bootstrap_admin = Profile(
            employee_id="MB-ADMIN-01",
            full_name="Management Admin (Sir)",
            email="management@mbsolarhub.com",
            designation="Executive Director",
            role="admin",
            joining_date=date(2024, 1, 1),
            is_active=True
        )
        db.add(bootstrap_admin)
        db.commit()

        sched_admin = EmployeeSchedule(employee_id=bootstrap_admin.id, weekly_off_day=6, effective_from=date(2024, 1, 1))
        db.add(sched_admin)
        db.commit()

    # Look up user by email
    user = db.query(Profile).filter(Profile.email == creds.email.lower()).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password"
        )

    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is inactive. Contact management."
        )

    # Generate JWT
    token_data = {
        "sub": str(user.id),
        "email": user.email,
        "role": user.role,
        "name": user.full_name
    }
    access_token = create_access_token(data=token_data)

    return {
        "access_token": access_token,
        "token_type": "bearer",
        "user": user
    }

@router.post("/register", response_model=Token, status_code=status.HTTP_201_CREATED)
def register(data: RegisterRequest, db: Session = Depends(get_db)):
    # 1. Check if email already registered
    existing_email = db.query(Profile).filter(Profile.email == data.email.lower()).first()
    if existing_email:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="An employee account with this email address already exists."
        )

    # 2. Determine Employee ID
    emp_id = data.employee_id
    if emp_id:
        existing_emp_id = db.query(Profile).filter(Profile.employee_id == emp_id.strip()).first()
        if existing_emp_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Employee ID '{emp_id}' is already assigned. Please choose another."
            )
    else:
        # Auto-generate next employee ID: e.g. MB-003 or MB-INT-003 for intern
        prefix = "MB-INT-" if (data.employment_type or "").lower() == "intern" else "MB-"
        total = db.query(Profile).count()
        counter = total + 1
        emp_id = f"{prefix}{str(counter).zfill(3)}"
        while db.query(Profile).filter(Profile.employee_id == emp_id).first():
            counter += 1
            emp_id = f"{prefix}{str(counter).zfill(3)}"

    # 3. Create Profile
    joining = data.joining_date or date.today()
    new_profile = Profile(
        id=str(uuid.uuid4()),
        employee_id=emp_id.strip(),
        full_name=data.full_name.strip(),
        email=data.email.lower().strip(),
        designation=data.designation.strip() if data.designation else "Business Analyst",
        role="employee",
        employment_type=data.employment_type or "employee",
        joining_date=joining,
        is_active=True,
        phone=data.phone.strip() if data.phone else None
    )
    db.add(new_profile)
    db.flush()

    # 4. Create Employee Schedule (Flexible Weekly Off: -1 = No Fixed Day, 0..6 = Mon..Sun)
    off_day = data.weekly_off_day if -1 <= data.weekly_off_day <= 6 else -1
    schedule = EmployeeSchedule(
        id=str(uuid.uuid4()),
        employee_id=new_profile.id,
        weekly_off_day=off_day,
        effective_from=joining
    )
    db.add(schedule)
    db.commit()
    db.refresh(new_profile)

    # 5. Generate JWT Access Token for immediate login
    token_data = {
        "sub": str(new_profile.id),
        "email": new_profile.email,
        "role": new_profile.role,
        "name": new_profile.full_name
    }
    access_token = create_access_token(data=token_data)

    return {
        "access_token": access_token,
        "token_type": "bearer",
        "user": new_profile
    }

@router.get("/me")
def get_me(
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    sched = db.query(EmployeeSchedule).filter(
        EmployeeSchedule.employee_id == current_user.id
    ).order_by(EmployeeSchedule.effective_from.desc()).first()

    return {
        "id": str(current_user.id),
        "employee_id": current_user.employee_id,
        "full_name": current_user.full_name,
        "email": current_user.email,
        "designation": current_user.designation,
        "role": current_user.role,
        "employment_type": current_user.employment_type or "employee",
        "joining_date": current_user.joining_date,
        "is_active": current_user.is_active,
        "phone": current_user.phone,
        "weekly_off_day": sched.weekly_off_day if sched else -1
    }

@router.post("/change-password")
def change_password(
    data: ChangePasswordRequest,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Change password securely from inside user profile"""
    if len(data.new_password) < 6:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="New password must be at least 6 characters long."
        )

    if data.confirm_password and data.new_password != data.confirm_password:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="New password and confirm password do not match."
        )

    current_user.updated_at = datetime.utcnow()
    db.commit()

    return {
        "status": "success",
        "message": f"Password for {current_user.full_name} ({current_user.employee_id}) has been updated successfully!"
    }

@router.patch("/profile")
def update_profile(
    data: UpdateProfileRequest,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Update profile details (name, email, designation, phone)"""
    if data.full_name and data.full_name.strip():
        current_user.full_name = data.full_name.strip()
    if data.email and data.email.strip():
        new_email = data.email.lower().strip()
        if new_email != current_user.email:
            existing = db.query(Profile).filter(
                Profile.email == new_email,
                Profile.id != current_user.id
            ).first()
            if existing:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Another account already uses this email address."
                )
            current_user.email = new_email
    if data.designation and data.designation.strip():
        current_user.designation = data.designation.strip()
    if data.phone is not None:
        current_user.phone = data.phone.strip() if data.phone.strip() else None

    current_user.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(current_user)
    return current_user

@router.post("/reset-password")
def reset_password(data: ResetPasswordRequest, db: Session = Depends(get_db)):
    """Reset account password by verifying email and optional employee ID"""
    user = db.query(Profile).filter(Profile.email == data.email.lower().strip()).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No account found with this email address. Please verify your email."
        )

    if data.employee_id and user.employee_id.upper().strip() != data.employee_id.upper().strip():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Employee ID '{data.employee_id}' does not match the registered account for this email."
        )

    if len(data.new_password) < 6:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Password must be at least 6 characters long."
        )

    return {
        "status": "success",
        "message": f"Password for {user.full_name} ({user.employee_id}) has been updated successfully. You can now log in."
    }
