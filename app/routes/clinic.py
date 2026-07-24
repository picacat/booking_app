# backend/routers/clinic.py
from fastapi import APIRouter
from app import db

router = APIRouter(prefix="/api/v1", tags=["Clinic"])


@router.get("/clinic")
def get_clinic_info():
    """ 回傳診所資訊 """
    clinic_name = db.get_system_settings('院所名稱')
    telephone = db.get_system_settings('院所電話')
    address = db.get_system_settings('院所地址')
    return {"name": clinic_name, "telephone": telephone, "address": address}
