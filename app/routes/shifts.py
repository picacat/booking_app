# app/routes/shifts.py
import datetime
from typing import Annotated, List

from fastapi import APIRouter, Query
from pydantic import BaseModel
from .. import db


router = APIRouter(prefix="/api/v1/shifts", tags=["shifts"])


class ShiftsResponse(BaseModel):
    """班別清單"""
    shifts: List[str] = []


class DoctorsResponse(BaseModel):
    """醫師清單"""
    doctors: List[str] = []


@router.get("", response_model=ShiftsResponse, summary="取得指定日期的班別")
def list_shifts(
    date: Annotated[datetime.date, Query(..., description="日期，格式：YYYY-MM-DD")]
):
    """取得指定日期的班別"""
    sql = """
        SELECT Period FROM doctor_month_schedule
        WHERE
           Year = %s AND
           Month = %s AND
           Day = %s AND
           CanReservation = 'True'
        GROUP BY Period
        ORDER BY FIELD(Period, '早班', '午班', '晚班')
    """
    rows = db.get_rows(sql, (date.year, date.month, date.day))

    return {"shifts": [row['Period'] for row in rows]}


@router.get("/doctors", response_model=DoctorsResponse, summary="取得指定日期與班別的醫師")
def list_doctors(
    date: Annotated[datetime.date | None, Query(description="日期，格式：YYYY-MM-DD")] = None,
    shift: Annotated[str | None, Query(description="班別")] = None,
):
    """取得指定日期與班別的醫師"""
    if not date or not shift:
        return {"doctors": []}

    sql = """
        SELECT Doctor FROM doctor_month_schedule
        WHERE
        Year = %s AND
        Month = %s AND
        Day = %s AND
        Period = %s AND
        Doctor IS NOT NULL AND
        CanReservation = 'True'
        GROUP BY Doctor
        ORDER BY Doctor
    """
    rows = db.get_rows(sql, (date.year, date.month, date.day, shift))

    return {"doctors": [row['Doctor'] for row in rows]}
