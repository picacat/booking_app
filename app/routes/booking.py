# routers/booking.py

import datetime

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel
from app import db, utils

router = APIRouter(prefix="/api/v1", tags=["booking"])


class Booking(BaseModel):
    """預約資料"""
    id: int
    reserve_date: datetime.date
    period: str
    doctor: str


@router.get("/booking", response_model=list[Booking])
def list_booking(pid: str = Query(..., min_length=2)):
    """查詢預約"""
    patient_key, name, is_first = utils.resolve_patient(pid.strip().upper())
    if patient_key is None:
        raise HTTPException(status_code=404, detail="PID not found")

    cond, cparams = utils.owner_condition(patient_key, name, is_first)
    sql = f"""
        SELECT
            ReserveKey AS id,
            DATE(ReserveDate) AS reserve_date,
            Period AS period,
            Doctor AS doctor
        FROM reserve
        WHERE DATE(ReserveDate) > %s AND {cond}
        ORDER BY ReserveDate
    """
    return db.get_rows(sql, (datetime.date.today(), *cparams))


@router.delete("/booking/{reserve_id}")
def cancel_booking(reserve_id: int, pid: str = Query(..., min_length=2)):
    """取消預約（需附身分證字號，且該筆預約必須屬於此病患）"""
    patient_key, name, is_first = utils.resolve_patient(pid.strip().upper())
    if patient_key is None:
        raise HTTPException(status_code=404, detail="查無此身分證號")

    cond, cparams = utils.owner_condition(patient_key, name, is_first)
    rows_affected = db.exec_sql(
        f"DELETE FROM reserve WHERE ReserveKey = %s AND {cond}",
        (reserve_id, *cparams))
    if rows_affected == 0:
        raise HTTPException(status_code=404,
                            detail="查無此預約，或該預約不屬於此身分證號")
    return {"ok": True}
