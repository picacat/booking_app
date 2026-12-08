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
    time: str = ""          # 預約時間 HH:MM；自選號模式才回傳，否則為空字串
    period: str
    doctor: str
    no: int | None = None   # 預約號碼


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
            ReserveDate AS reserve_dt,
            Period AS period,
            Doctor AS doctor,
            ReserveNo AS no
        FROM reserve
        WHERE DATE(ReserveDate) > %s AND {cond}
        ORDER BY ReserveDate
    """
    rows = db.get_rows(sql, (datetime.date.today(), *cparams))

    # 「月顯示版本顯示時間表」= Y 才顯示預約時間
    show_time = utils.is_slot_mode()
    for row in rows:
        dt = row.pop('reserve_dt')
        row['reserve_date'] = dt.date()
        # 時間為 00:00 代表班表沒有設定時間，不顯示
        row['time'] = dt.strftime('%H:%M') if show_time and dt.strftime('%H:%M') != '00:00' else ''
        row['no'] = utils.get_integer(row['no']) or None

    return rows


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
