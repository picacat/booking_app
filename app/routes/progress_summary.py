# -*- coding: utf-8 -*-
"""
看診進度表 API：/api/v1/progress_summary
回傳欄位：doctor, current_no, waiting_count
"""
from typing import List, Optional
from datetime import date

import datetime
from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel
from app import db

# 這支 Router 會被 main.py include
router = APIRouter(prefix="/api/v1", tags=["progress"])


# ---- Pydantic 模型 ----
class ProgressItem(BaseModel):
    """看診進度表項目"""
    doctor: str
    current_no: Optional[int] = None
    waiting_count: int = 0


# ---- 資料庫版本（MariaDB / MySQL）----
def load_progress_from_db(target_date: date, period: Optional[str]) -> List[ProgressItem]:
    """從資料庫載入看診進度表"""
    waiting_list = get_waiting_list(target_date, period)

    return_list = []
    for item in waiting_list:
        return_list.append(
            ProgressItem(
                doctor=item['doctor'],
                current_no=item['current_no'],
                waiting_count=item['waiting_count']
            )
        )

    return return_list


@router.get("/progress_summary", response_model=List[ProgressItem])
def progress_summary(
    d: Optional[date] = Query(default=None, description="查詢日期，預設=今天"),
    period: Optional[str] = Query(default=None, description="班別（例如：早班/午班/晚班），可省略"),
):
    """回傳看診進度表"""
    print("--- DOCKER START TEST ---", flush=True)
    try:
        target_date = d or date.today()
        target_period = period or get_current_period()
        
        return load_progress_from_db(target_date=target_date, period=target_period)
    except RuntimeError as e:
        raise HTTPException(status_code=500, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail="progress_summary 例外：" + repr(e))


def get_current_period():
    '''
        取得目前班別
    '''
    try:
        current_time = datetime.datetime.now().strftime('%H:%M')
    except Exception:
        print('time error', flush=True)

    try:
        if current_time >= db.get_system_settings('晚班時間'):
            period = '晚班'
        elif current_time >= db.get_system_settings('午班時間'):
            period = '午班'
        else:
            period = '早班'
    except TypeError:
        period = None

    return period


def get_waiting_list(target_date, current_period):
    '''
        取得候診資料
    '''
    waiting_list = []
    today = target_date

    sql = '''
        SELECT Doctor FROM wait
        WHERE
            DATE(CaseDate) = %s AND
            Period = %s AND
            Doctor IS NOT NULL AND LENGTH(Doctor) > 0 AND Doctor != "全部醫師" AND
            RegistNo > 0
        GROUP BY Doctor
        ORDER BY Room
    '''
    rows = db.get_rows(sql, (today, current_period))

    if not rows:  # 目前當班門診沒有候診人數
        sql = '''
            SELECT Doctor FROM wait
            WHERE
                DATE(CaseDate) = %s AND
                Doctor IS NOT NULL AND LENGTH(Doctor) > 0 AND Doctor != "全部醫師" AND
                DoctorDone = "False" AND
                RegistNo > 0
            GROUP BY Doctor
            ORDER BY Room
        '''
        rows = db.get_rows(sql, (today,))
        if not rows:  # 完全沒有上一班存留下的候診人數
            return waiting_list

    for row in rows:
        doctor = row['Doctor']  # 先找看診中的號碼
        sql = '''
            SELECT WaitKey FROM wait
            WHERE
                DATE(CaseDate) = %s AND
                Period = %s AND
                Doctor = %s AND
                RegistNo > 0 and
                DoctorDone = "False"
        '''
        waiting_list_rows = db.get_rows(sql, (today, current_period, doctor))
        waiting_list_count = len(waiting_list_rows)
        
        sql = '''
            SELECT * FROM wait
            WHERE
                DATE(CaseDate) = %s AND
                Period = %s AND
                Doctor = %s AND
                RegistNo > 0 and
                DoctorDone = "False" AND
                InProgress = "Y"
            ORDER BY RegistNo LIMIT 1
        '''
        waiting_rows = db.get_rows(sql, (today, current_period, doctor))

        if not waiting_rows:  # 找不到當班看診中的疹號，再找候診中排名第一的號碼
            # 找已看完診最後一個診號
            sql = '''
                SELECT * FROM wait
                WHERE
                    DATE(CaseDate) = %s AND
                    Doctor = %s AND
                    Period = %s AND
                    DoctorDone = "True" AND
                    RegistNo > 0
                ORDER BY RegistNo DESC LIMIT 1
            '''
            waiting_rows = db.get_rows(sql, (today, doctor, current_period))

            if not waiting_rows:  # 沒有已就診中就找候診診第一號
                sql = '''
                    SELECT * FROM wait
                    WHERE
                        DATE(CaseDate) = %s AND
                        Period = %s AND
                        Doctor = %s AND
                        RegistNo > 0 and
                        DoctorDone = "False"
                    ORDER BY RegistNo LIMIT 1
                '''
                waiting_rows = db.get_rows(sql, (today, current_period, doctor))

        if not waiting_rows:
            continue

        waiting_row = waiting_rows[0]
        room = waiting_row['Room']
        regist_no = waiting_row['RegistNo']

        if db.get_system_settings('線上看診號同步') == 'Y':
            sql = '''
                SELECT * FROM seq_number
                WHERE
                    CaseDate = %s AND
                    Room = %s
            '''
            seq_rows = db.get_rows(sql, (today, room))
            if seq_rows:
                seq_number = seq_rows[0]['SeqNumber']
                regist_no = seq_number

        waiting_list.append(
            {'doctor': doctor, 'current_no': regist_no, 'waiting_count': waiting_list_count}
        )

    return waiting_list
