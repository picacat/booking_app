# app/routes/available.py
import datetime

from fastapi import APIRouter
from app import db

router = APIRouter(prefix="/api/v1/available", tags=["available"])


@router.get("")
def list_available():
    """主動回傳一串可預約日期清單"""
    now = datetime.datetime.now()
    current_year = now.year
    current_month = now.month

    sql = """
        SELECT Year, Month, Day FROM doctor_month_schedule
        WHERE
            (
                (Year = %s AND Month >= %s) OR
                (Year > %s)
            ) AND
            CanReservation = 'True'
        GROUP BY Year, Month, Day
        ORDER BY Year, Month, Day
    """
    params = (current_year, current_month, current_year) 
    rows = db.get_rows(sql, params)

    dates = []
    for row in rows:
        year = row['Year']
        month = row['Month']
        day = row['Day']
        dates.append(f'{year}-{month:0>2}-{day:0>2}')

    return {"dates": dates}
