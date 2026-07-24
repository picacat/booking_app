"""日期函數"""
# app/routes/roster_mock.py

from datetime import datetime
from fastapi import APIRouter, Query
from app import db

router = APIRouter()


def get_week(date_str):
    """取得星期"""
    weekday = {
        0: '週一',
        1: '週二',
        2: '週三',
        3: '週四',
        4: '週五',
        5: '週六',
        6: '週日',
    }
    
    date_obj = datetime.strptime(date_str, "%Y-%m-%d").date()
    weekday_num = date_obj.weekday()

    return weekday[weekday_num]


def get_doctor(schedule_rows, day, period):
    """取得醫師"""
    doctor = []
    for row in schedule_rows:
        if row['Day'] == day and row['Period'] == period and row['CanReservation'] == 'True':
            doctor.append(row['Doctor'])

    return doctor


def get_data(year, month):
    """取得班表"""
    sql = '''
       SELECT * FROM doctor_month_schedule
       WHERE
           Year = %s AND Month = %s
       ORDER BY Day, Period, Doctor
    '''
    schedule_rows = db.get_rows(sql, (year, month))

    sql = '''
       SELECT Day FROM doctor_month_schedule
       WHERE
           Year = %s AND Month = %s
       GROUP BY Day
       ORDER BY Day
    '''
    rows = db.get_rows(sql, (year, month))

    now = datetime.now()

    data = []
    for row in rows:
        day = row['Day']
        if year == now.year and month == now.month and day <= now.day:  # 今天以前都不要顯示
            continue

        date_str = f'{year}-{month:0>2}-{day:0>2}'
        weekday = get_week(date_str)
        doctor1 = get_doctor(schedule_rows, day, period='早班')
        doctor2 = get_doctor(schedule_rows, day, period='午班')
        doctor3 = get_doctor(schedule_rows, day, period='晚班')
        data.append({
            'date': date_str,
            'weekday': weekday,
            'morning': doctor1,
            'noon': doctor2,
            'night': doctor3
        })

    return {"rows": data}


@router.get("/api/v1/roster")
def get_roster(year: int = Query(...), month: int = Query(...), doctor: str = Query("all")):
    """取得班表"""
    data = get_data(year, month)

    if doctor == "all":
        return data

    filtered_rows = []
    for r in data["rows"]:
        if any(doctor in lst for lst in [r["morning"], r["noon"], r["night"]]):
            filtered_rows.append({
                "date": r["date"],
                "weekday": r["weekday"],
                "morning": [d for d in r["morning"] if d == doctor],
                "noon":    [d for d in r["noon"] if d == doctor],
                "night":   [d for d in r["night"] if d == doctor],
            })

    return {"rows": filtered_rows}
