"""儲存預約記錄"""

import datetime
from fastapi import Query
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from .. import utils
from .. import db

router = APIRouter(prefix="/api/v1/records", tags=["records"])


class RecordIn(BaseModel):
    """預約資料"""
    date: datetime.date          # "YYYY-MM-DD"
    pid: str            # 身分證（前端請送 pid）
    shift: str          # "早班" / "午班" / "晚班"
    doctor: str         # 醫師姓名


@router.post("", summary="建立/更新預約（同人同日同班別唯一）")
def save_record(data: RecordIn):
    """建立/更新預約（同人同日同班別唯一）"""
    # 步驟1: 先檢查病人是否存在
    patient_key, name = utils.get_patient_data(data.pid)
    if patient_key is None:
        raise HTTPException(
            status_code=404,
            detail=f"查無身份證字號 {data.pid} 的資料，若您是首次初診預約，請至診所現場門診掛號。"
        )

    # 步驟2: 檢查病人是否在黑名單內
    if utils.is_in_permission_list('黑名單', data.date, patient_key):
        raise HTTPException(
            status_code=404,
            detail="系統發生錯誤，請與聯絡診所，謝謝。"
        )

    # 步驟3: 檢查病人爽約次數是否超過系統設定的上限
    if not utils.check_reservation_missing_appointment(data.date, patient_key):  # 檢查爽約次數
        raise HTTPException(
            status_code=404,
            detail="您的預約爽約次數超過上限，請與診所聯絡，謝謝。"
        )

    # 步驟4: 檢查病人預約次數是否超過系統設定的上限
    if not utils.check_reservation_limit(patient_key, data.doctor):  # 檢查爽約次數
        raise HTTPException(
            status_code=404,
            detail="您的預約次數已經超過可預約上限，請與診所聯絡，謝謝。"
        )

    # 步驟5: 檢查病人是否當天重複預約
    if utils.is_reservation_duplicate(data.date, patient_key):
        raise HTTPException(
            status_code=404,
            detail=f"您在 {data.date} 已經預約過了，請選擇其他的時段重新預約，謝謝。"
        )

    # 步驟6: 檢查預約當日是否還有名額
    reserve_no, reserve_time = utils.get_reserve_data(data.date, data.shift, data.doctor)
    if reserve_no is None:
        raise HTTPException(
            status_code=404,
            detail="很抱歉！預約已滿，麻煩您至診所現場門診掛號。"
        )

    reservation_date = data.date.strftime('%Y-%m-%d') + ' ' + reserve_time
    insert_reservation(reservation_date, data.shift, data.doctor, patient_key, name, reserve_no)
    return {
        "ok": True,
        "message": (
            f"預約成功，您的預約資料如下：\n\n"
            f"預約日期: {data.date}\n"
            f"班別: {data.shift}\n"
            f"醫師: {data.doctor}\n"
            f"預約號: {reserve_no}"
        ),
    }

def insert_reservation(reserve_date, period, doctor, patient_key, name, reserve_no):
    """新增預約資料"""
    now = datetime.datetime.now()
    sql = """
        INSERT INTO reserve
            (ReserveDate, Period, Doctor, PatientKey, Name, ReserveNo, Source, CreateTime)
        VALUES
            (%s, %s, %s, %s, %s, %s, '網路預約', %s)
    """
    params = (reserve_date, period, doctor, patient_key, name, reserve_no, now)
    db.exec_sql(sql, params)


@router.get("/{d}", summary="查某日全部預約")
def get_records_by_date(d: datetime.date):
    """查某日全部預約"""
    # 假設 id_records 是一個 View 或 Table
    sql = "SELECT date, shift, doctor, pid FROM id_records WHERE date = %s ORDER BY shift, doctor"
    rows = db.get_rows(sql, (d,))
    if not rows:
        raise HTTPException(404, "Not found")

    return {"items": rows}


@router.get("", summary="查特定使用者的所有預約")
def list_records(pid: str = Query(..., description="身分證號")):
    """查特定使用者的所有預約（新到舊）"""
    # 🔒 安全修正：強制過濾 PID，不讓使用者看到別人的資料
    sql = "SELECT date, shift, doctor, pid FROM id_records WHERE pid = %s ORDER BY date DESC, shift"
    rows = db.get_rows(sql, (pid,))
    return {"items": rows}