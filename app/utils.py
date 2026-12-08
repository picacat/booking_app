""" 業務邏輯程式 2025-11-28 """

import datetime
import re
from app import db


FIRST_VISIT_SOURCE = '網路初診預約'
# TW_ID_RE = re.compile(r'^[A-Z][12]\d{8}$')
TW_ID_RE = re.compile(r'^[A-Z][1289A-D]\d{8}$')   # 身分證、新式／舊式居留證


def resolve_patient(pid):
    '''
        找病人：先找正式病歷，再找尚未報到的網路初診
        回傳 (key, name, is_first_visit)；都查無回傳 (None, None, False)
    '''
    patient_key, name = get_patient_data(pid)
    if patient_key is not None:
        return patient_key, name, False

    rows = db.get_rows(
        'SELECT TempPatientKey, Name FROM temp_patient WHERE ID = %s '
        'ORDER BY TempPatientKey DESC LIMIT 1', (pid,))
    if rows:
        return rows[0]['TempPatientKey'], rows[0]['Name'], True

    return None, None, False


def owner_condition(patient_key, name, is_first_visit):
    '''
        回傳 (WHERE 片段, 參數)，圈出「這個人」的預約
        reserve.PatientKey 對正式病人是 PatientKey、對初診是 TempPatientKey，
        兩邊流水號會撞，必須額外區分
    '''
    if is_first_visit:
        return ('PatientKey = %s AND Source = %s AND Name = %s',
                (patient_key, FIRST_VISIT_SOURCE, name))

    # 正式病人：排除「尚未報到的初診預約」（temp_patient 還在的那些）
    return ("PatientKey = %s AND NOT (IFNULL(Source, '') = %s "
            "AND PatientKey IN (SELECT TempPatientKey FROM temp_patient))",
            (patient_key, FIRST_VISIT_SOURCE))


def has_pending_reservation(temp_key, name):
    '''
        初診病人是否已有今天（含）以後、尚未報到的預約
    '''
    cond, params = owner_condition(temp_key, name, True)
    sql = f'SELECT 1 FROM reserve WHERE {cond} AND DATE(ReserveDate) >= CURDATE() LIMIT 1'
    return bool(db.get_rows(sql, params))


def insert_temp_patient(pid, fv):
    '''
        建立暫存初診資料，回傳 TempPatientKey
        手機號碼存 Cellphone，市話存 PhoneNo
    '''
    phone = re.sub(r'[\s\-]', '', fv.phone)
    is_mobile = phone.startswith('09') and len(phone) == 10
    sql = '''
        INSERT INTO temp_patient (Name, ID, Birthday, PhoneNo, Cellphone)
        VALUES (%s, %s, %s, %s, %s)
    '''
    params = (fv.name.strip(), pid, fv.birthday,
              None if is_mobile else phone,
              phone if is_mobile else None)
    return db.insert_and_get_id(sql, params)


def is_reservation_duplicate(reserve_date, patient_key):
    '''
        預約是否已經存在（正式病人用）
    '''
    cond, params = owner_condition(patient_key, None, False)
    sql = f'SELECT ReserveKey FROM reserve WHERE DATE(ReserveDate) = %s AND {cond}'
    rows = db.get_rows(sql, (reserve_date, *params))
    return bool(rows)


def get_integer(value):
    """轉換成整數"""

    if value is None or value == '':
        return 0

    try:
        value = str(value).replace(',', '')
        return int(float(value))
    except ValueError:
        return 0


def get_patient_data(pid):
    '''
        取得病患的資料
    '''
    sql = 'SELECT PatientKey, Name FROM patient WHERE ID = %s'
    rows = db.get_rows(sql, (pid,))

    if not rows:
        return None, None
    else:
        row = rows[0]
        return row['PatientKey'], row['Name']


def get_weekday(reserve_date):
    '''
        取得星期名稱
    '''
    weekday_name_dict = {
        1: '星期一',
        2: '星期二',
        3: '星期三',
        4: '星期四',
        5: '星期五',
        6: '星期六',
        7: '星期日',
    }

    weekday = reserve_date.weekday() + 1  # mon = 1, tue = 2, ... sun = 7

    return weekday_name_dict[weekday]


SLOT_TYPES = ('初複診', '初診', '複診')
SLOT_MODE_SETTING = '月顯示版本顯示時間表'


def is_slot_mode():
    '''
        是否讓病人自選號碼（顯示時間表）
        系統設定「月顯示版本顯示時間表」= Y 才開啟；未設定時維持自動配號
    '''
    return db.get_system_settings(SLOT_MODE_SETTING) == 'Y'


def _normalize_slot_type(value, no_first_online):
    '''
        號碼性質：初診 / 複診 / 初複診（其他值一律視為初複診）
        系統設定「不開放初診網路預約」= Y 時，全部號碼都只開放複診
    '''
    if no_first_online:
        return '複診'
    value = (value or '').strip()
    return value if value in ('初診', '複診') else '初複診'


def is_slot_allowed(slot_type, is_first_visit):
    '''
        號碼性質是否允許此病人預約
    '''
    if slot_type == '初診':
        return is_first_visit
    if slot_type == '複診':
        return not is_first_visit
    return True


def get_slots(reserve_date, period, doctor):
    '''
        取得某日某班某醫師的所有號碼（已排除隱藏號碼）
        回傳依號碼排序的 list：
            {'no': 3, 'time': '09:10', 'type': '初複診', 'taken': False}
        一次撈完班表、隱藏號碼、已預約號碼，共 3 句 SQL（舊版每個號碼要查 2 次）
    '''
    weekday = get_weekday(reserve_date)

    # 1. 班表：指定星期優先，沒有才用一般班表（Weekday IS NULL）
    sql = '''
        SELECT ReserveNo, Time, ReserveType FROM reservation_table
        WHERE Weekday = %s AND Period = %s AND Doctor = %s
    '''
    rows = db.get_rows(sql, (weekday, period, doctor))
    if not rows:
        sql = '''
            SELECT ReserveNo, Time, ReserveType FROM reservation_table
            WHERE Weekday IS NULL AND Period = %s AND Doctor = %s
        '''
        rows = db.get_rows(sql, (period, doctor))
    if not rows:
        return []

    # 2. 隱藏號碼
    sql = '''
        SELECT ReserveNo FROM reservation_table_hide
        WHERE Weekday = %s AND Period = %s AND Doctor = %s
    '''
    hidden = {get_integer(r['ReserveNo'])
              for r in db.get_rows(sql, (weekday, period, doctor))}

    # 3. 當天已被預約的號碼
    sql = '''
        SELECT ReserveNo FROM reserve
        WHERE DATE(ReserveDate) = %s AND Period = %s AND Doctor = %s
    '''
    taken = {get_integer(r['ReserveNo'])
             for r in db.get_rows(sql, (reserve_date, period, doctor))}

    no_first_online = db.get_system_settings('不開放初診網路預約') == 'Y'

    slots = {}
    for row in rows:
        no = get_integer(row['ReserveNo'])
        if no <= 0 or no in hidden or no in slots:   # 無效、隱藏、重複的號碼略過
            continue
        slots[no] = {
            'no': no,
            'time': str(row['Time'] or '').strip(),
            'type': _normalize_slot_type(row.get('ReserveType'), no_first_online),
            'taken': no in taken,
        }

    return sorted(slots.values(), key=lambda s: s['no'])


def find_slot(reserve_date, period, doctor, reserve_no):
    '''
        取得指定號碼；不存在（或被隱藏）回傳 None
    '''
    for slot in get_slots(reserve_date, period, doctor):
        if slot['no'] == reserve_no:
            return slot
    return None


def get_reserve_data(reserve_date, period, doctor, is_first_visit=False):
    '''
        自動配號：取得此病人可預約的第一個號碼（依時間、號碼排序）
        回傳 (reserve_no, reserve_time)；額滿回傳 (None, None)
    '''
    candidates = [
        s for s in get_slots(reserve_date, period, doctor)
        if not s['taken'] and is_slot_allowed(s['type'], is_first_visit)
    ]
    if not candidates:
        return None, None

    slot = min(candidates, key=lambda s: (s['time'], s['no']))
    return slot['no'], slot['time']


def is_reservation_full(reserve_date, period, doctor, reserve_no):
    '''
        是否預約已滿
    '''
    sql = '''
        SELECT * FROM reserve
        WHERE
            DATE(ReserveDate) = %s AND
            Period = %s AND
            Doctor = %s AND
            ReserveNo = %s
        LIMIT 1
    '''
    rows = db.get_rows(sql, (reserve_date, period, doctor, reserve_no))

    if not rows:
        return False

    return True


def is_in_permission_list(permission_type, reserve_date, patient_key):
    '''
        是否在黑名單內
    '''
    sql = '''
        SELECT * FROM permission_list
        WHERE
            PermissionType = %s AND
            PatientKey = %s AND
            StartDate <= %s AND
            EndDate >= %s
    '''
    rows = db.get_rows(sql, (permission_type, patient_key, reserve_date, reserve_date))

    if not rows:
        return False

    return True


def check_reservation_missing_appointment(reservation_date, patient_key):
    '''
        檢查爽約記錄
    '''
    if is_in_permission_list('白名單', reservation_date, patient_key):
        return True

    now = datetime.datetime.now()

    # 取得系統設定
    duration = get_integer(db.get_system_settings('爽約期間'))  # 幾天
    max_missed = get_integer(db.get_system_settings('爽約次數'))  # 幾次

    start_date = (now - datetime.timedelta(days=duration)).strftime('%Y-%m-%d')
    end_date = now.strftime('%Y-%m-%d')  # 不包含當天

    cond, cparams = owner_condition(patient_key, None, False)
    sql = f'''
        SELECT COUNT(*) as cnt
        FROM reserve
        WHERE
            ReserveDate >= %s AND
            ReserveDate < %s AND
            Arrival = 'False' AND
            {cond}
    '''
    rows = db.get_rows(sql, (start_date, end_date, *cparams))
    absent_count = rows[0]['cnt'] if rows else 0

    return absent_count < max_missed


def get_reservation_times(start_date, patient_key, doctor):
    """ 取得預約資料 """

    # 1. 決定 SQL 結構
    cond, cparams = owner_condition(patient_key, None, False)
    sql = f'''
        SELECT * FROM reserve
        WHERE
            (ReserveDate >= %s) AND
            {cond} AND
            (Arrival = 'False')
    '''
    params = [f'{start_date} 00:00:00', *cparams]

    # 2. 根據系統設定動態增加 WHERE 條件和參數
    if db.get_system_settings('預約次數不同醫師分別計算') == 'Y':
        sql += ' AND Doctor = %s'
        params.append(doctor)

    # 3. 執行查詢
    rows = db.get_rows(sql, tuple(params))
    return len(rows)


def check_reservation_limit(patient_key, doctor):
    """ 檢查預約次數是否超過限制 """

    today = datetime.datetime.today().date().strftime('%Y-%m-%d')
    reservation_times = get_reservation_times(today, patient_key, doctor)
    reserve_limit = get_integer(db.get_system_settings('預約次數限制'))

    if reservation_times > reserve_limit:
        return False

    return True
