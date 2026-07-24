# routers/booking.py

import datetime
from typing import List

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


@router.get("/booking", response_model=List[Booking])
def list_booking(pid: str = Query(..., min_length=2)):
    """查詢預約"""
    patient_key, _ = utils.get_patient_data(pid)
    if patient_key is None:
        raise HTTPException(status_code=404, detail="PID not found")      

    now_date = datetime.date.today()

    sql = """
        SELECT
            ReserveKey AS id,
            DATE(ReserveDate) AS reserve_date,
            Period AS period,
            Doctor AS doctor
        FROM reserve
        WHERE
            DATE(ReserveDate) > %s AND
            PatientKey = %s
        ORDER BY ReserveDate
    """
    rows = db.get_rows(sql, (now_date, patient_key))

    return rows


@router.delete("/booking/{reserve_id}")
def cancel_booking(reserve_id: int, pid: str = Query(..., min_length=2)):
    """取消預約（需附身分證字號，且該筆預約必須屬於此病患）"""
    patient_key, _ = utils.get_patient_data(pid)
    if patient_key is None:
        raise HTTPException(status_code=404, detail="查無此身分證號")

    # 同時比對 ReserveKey 與 PatientKey，防止他人猜測編號取消別人的預約
    sql = "DELETE FROM reserve WHERE ReserveKey=%s AND PatientKey=%s"
    rows_affected = db.exec_sql(sql, (reserve_id, patient_key))
    if rows_affected == 0:
        raise HTTPException(
            status_code=404, detail="查無此預約，或該預約不屬於此身分證號")

    return {"ok": True}
