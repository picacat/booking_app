""" 業務邏輯程式 2025-11-28 """

import datetime
from app import db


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


def is_reservation_duplicate(reserve_date, patient_key):
    '''
        預約是否已經存在
    '''
    sql = '''
        SELECT ReserveKey FROM reserve
        WHERE
            DATE(ReserveDate) = %s AND
            PatientKey = %s
    '''
    rows = db.get_rows(sql, (reserve_date, patient_key))

    if not rows:
        return False
    else:
        return True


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


def get_reserve_data(reserve_date, period, doctor):
    '''
        取得預約診號及時間
    '''
    weekday = get_weekday(reserve_date)
    rows = get_reservation_available_rows(reserve_date, weekday, period, doctor)
    if not rows:
        return None, None

    row = rows[0]
    reserve_no = row['ReserveNo']
    reserve_time = row['Time']

    return reserve_no, reserve_time


def get_reservation_available_rows(reserve_date, weekday, period, doctor):
    '''
        取得預約班表資料
    '''
    sql = '''
        SELECT ReserveNo, Time FROM reservation_table
        WHERE
            Weekday = %s AND
            Period = %s AND
            Doctor = %s
        ORDER BY Time, ReserveNo
    '''
    rows = db.get_rows(sql, (weekday, period, doctor))

    if not rows:
        sql = '''
            SELECT * FROM reservation_table
            WHERE
                Weekday IS NULL AND
                Period = %s AND
                Doctor = %s
            ORDER BY ReserveNo
        '''
        rows = db.get_rows(sql, (period, doctor))

    if len(rows) <= 0:
        return []

    available_rows = []
    for row in rows:
        reserve_no = int(row['ReserveNo'])
        if is_reservation_table_hide(
                weekday, period, doctor, reserve_no):
            continue

        if is_reservation_full(reserve_date, period, doctor, reserve_no):
            continue

        available_rows.append(row)

    return available_rows


def is_reservation_table_hide(weekday, period, doctor, reserve_no):
    '''
        是否為隱藏班表
    '''
    sql = '''
        SELECT ReservationTableHideKey FROM reservation_table_hide
        WHERE
            Weekday = %s AND
            Period = %s AND
            Doctor = %s AND
            ReserveNo = %s
    '''
    rows = db.get_rows(sql, (weekday, period, doctor, reserve_no))

    if not rows:
        return False
    else:
        return True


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

    sql = '''
        SELECT COUNT(*) as cnt
        FROM reserve
        WHERE
            ReserveDate >= %s AND
            ReserveDate < %s AND
            Arrival = 'False' AND
            PatientKey = %s
    '''
    rows = db.get_rows(sql, (start_date, end_date, patient_key))
    absent_count = rows[0]['cnt'] if rows else 0

    return absent_count < max_missed


def get_reservation_times(start_date, patient_key, doctor):
    """ 取得預約資料 """

    # 1. 決定 SQL 結構
    sql = '''
        SELECT * FROM reserve
        WHERE
            (ReserveDate >= %s) AND
            PatientKey = %s AND
            (Arrival = 'False')
    '''
    params = [f'{start_date} 00:00:00', patient_key]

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
