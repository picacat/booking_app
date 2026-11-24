"""儲存預約記錄"""

import datetime
from fastapi import Query
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field
from .. import utils
from .. import db

router = APIRouter(prefix="/api/v1/records", tags=["records"])


class FirstVisitIn(BaseModel):
    """初診基本資料"""
    name: str = Field(..., min_length=1, max_length=20)
    birthday: datetime.date
    phone: str = Field(..., pattern=r'^[0-9\-\s]{8,15}$')


class RecordIn(BaseModel):
    """預約資料"""
    date: datetime.date
    pid: str
    shift: str
    doctor: str
    no: int | None = Field(None, gt=0)        # 病人自選的號碼；沒帶就自動配號
    first_visit: FirstVisitIn | None = None   # 初診才會帶


SLOT_TYPE_MESSAGE = {
    '初診': "此號碼僅開放初診，請選擇其他號碼。",
    '複診': "此號碼僅開放複診，初診請選擇其他號碼。",
}


def check_slot(data, is_first):
    """檢查病人自選的號碼：存在、未被預約、初複診性質相符；回傳該號碼"""
    slot = utils.find_slot(data.date, data.shift, data.doctor, data.no)
    if slot is None:
        raise HTTPException(400, detail="此號碼不開放預約，請重新選擇。")
    if slot['taken']:
        raise HTTPException(
            status_code=409,
            detail={"code": "slot_taken", "message": "此號碼剛被預約，請重新選擇號碼。"},
        )
    if not utils.is_slot_allowed(slot['type'], is_first):
        raise HTTPException(400, detail=SLOT_TYPE_MESSAGE[slot['type']])
    return slot


@router.post("", summary="建立預約")
def save_record(data: RecordIn):
    """建立預約"""
    pid = data.pid.strip().upper()
    patient_key, name, is_first = utils.resolve_patient(pid)

    # 自選號：先檢查號碼，避免初診病人填完基本資料才發現號碼不能約
    slot = None
    if data.no is not None and utils.is_slot_mode():   # 自動配號模式忽略前端送來的號碼
        slot = check_slot(data, patient_key is None or is_first)

    # 步驟1: 正式病歷與暫存初診都查無 → 初診
    if patient_key is None:
        if data.first_visit is None:
            # 特殊代碼：讓前端彈出初診資料視窗
            # （某些診所若不開放網路初診，在這裡加 system_settings 判斷直接擋下）
            raise HTTPException(
                status_code=404,
                detail={"code": "first_visit",
                        "message": "查無您的就診紀錄，初診請填寫基本資料。"},
            )
        if not utils.TW_ID_RE.fullmatch(pid):
            raise HTTPException(400, detail="身分證字號格式不正確。")
        if not datetime.date(1900, 1, 1) < data.first_visit.birthday <= datetime.date.today():
            raise HTTPException(400, detail="生日不正確，請重新輸入。")
        is_first = True
        name = data.first_visit.name.strip()

    if is_first:
        # 初診限一筆待報到預約：避免報到轉正後留下孤兒預約，也防止灌爆名額
        if patient_key is not None and utils.has_pending_reservation(patient_key, name):
            raise HTTPException(
                status_code=404,
                detail="初診預約僅限一筆，請於報到後再預約下次門診，謝謝。")
    else:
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

    # 步驟6: 決定號碼
    if slot is not None:
        # 自選號：寫入前再確認一次，縮小兩人同時搶同一號的空窗
        reserve_no, reserve_time = slot['no'], slot['time']
        if utils.is_reservation_full(data.date, data.shift, data.doctor, reserve_no):
            raise HTTPException(
                status_code=409,
                detail={"code": "slot_taken", "message": "此號碼剛被預約，請重新選擇號碼。"},
            )
    else:
        # 自動配號：依初複診性質取第一個可預約的號碼
        reserve_no, reserve_time = utils.get_reserve_data(
            data.date, data.shift, data.doctor, is_first)
        if reserve_no is None:
            raise HTTPException(
                status_code=404,
                detail="很抱歉！預約已滿，麻煩您至診所現場門診掛號。"
            )

    # 確定有名額才建暫存初診資料，不留孤兒
    if patient_key is None:
        patient_key = utils.insert_temp_patient(pid, data.first_visit)

    reservation_date = data.date.strftime('%Y-%m-%d') + ' ' + (reserve_time or '00:00')
    source = utils.FIRST_VISIT_SOURCE if is_first else '網路預約'
    insert_reservation(reservation_date, data.shift, data.doctor,
                       patient_key, name, reserve_no, source)

    return {
        "ok": True,
        "message": "預約成功，您的預約資料如下：",
        "reservation": {
            "date": str(data.date),
            "shift": data.shift,
            "doctor": data.doctor,
            "no": reserve_no,
            "time": reserve_time if db.get_system_settings('預約班表不顯示時間') != 'Y' else "",
            "note": "(此為預約順序，不代表正式掛號可取得此號)",
        },
    }


def insert_reservation(reserve_date, period, doctor, patient_key, name, reserve_no,
                       source='網路預約'):
    """新增預約資料"""
    now = datetime.datetime.now()
    sql = """
        INSERT INTO reserve
            (ReserveDate, Period, Doctor, PatientKey, Name, ReserveNo, Source, CreateTime)
        VALUES
            (%s, %s, %s, %s, %s, %s, %s, %s)
    """
    params = (reserve_date, period, doctor, patient_key, name, reserve_no, source, now)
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