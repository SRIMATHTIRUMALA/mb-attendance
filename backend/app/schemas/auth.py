from pydantic import BaseModel, EmailStr
from typing import Optional, Union
from uuid import UUID
from datetime import date, datetime

class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: "UserProfile"

class TokenPayload(BaseModel):
    sub: str
    email: Optional[str] = None
    role: Optional[str] = "employee"
    exp: Optional[int] = None

class LoginRequest(BaseModel):
    email: EmailStr
    password: str

class ResetPasswordRequest(BaseModel):
    email: EmailStr
    employee_id: Optional[str] = None
    new_password: str

class ChangePasswordRequest(BaseModel):
    current_password: Optional[str] = None
    new_password: str
    confirm_password: Optional[str] = None

class UpdateProfileRequest(BaseModel):
    full_name: Optional[str] = None
    email: Optional[EmailStr] = None
    designation: Optional[str] = None
    phone: Optional[str] = None

class RegisterRequest(BaseModel):
    full_name: str
    email: EmailStr
    password: str
    employee_id: Optional[str] = None
    designation: str = "Business Analyst"
    employment_type: str = "employee"  # 'employee' or 'intern'
    phone: Optional[str] = None
    weekly_off_day: int = -1  # -1=Flexible (No Fixed Day), 0=Monday..6=Sunday
    joining_date: Optional[date] = None

class UserProfile(BaseModel):
    id: Union[str, UUID]
    employee_id: str
    full_name: str
    email: str
    designation: str
    role: str
    employment_type: str = "employee"
    joining_date: date
    is_active: bool
    phone: Optional[str] = None

    class Config:
        from_attributes = True

Token.model_rebuild()
