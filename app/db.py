import os
import time

from dotenv import load_dotenv
from mysql.connector.pooling import MySQLConnectionPool 
from mysql.connector import Error as DBError


load_dotenv()

DB_CONFIG = {
    "host": os.getenv("DB_HOST"),
    "port": os.getenv("DB_PORT"),
    "user": os.getenv("DB_USER"),
    "password": os.getenv("DB_PASS"),
    "database": os.getenv("DB_NAME"),
}


connection_pool = None


def get_pool():
    """確保連線池存在，若不存在則建立"""
    global connection_pool
    if connection_pool is None:
        # 嘗試建立連線池，增加重試機制
        for i in range(5):
            try:
                connection_pool = MySQLConnectionPool(
                    pool_name="calendar_pool",
                    pool_size=10,
                    **DB_CONFIG
                )
                print("Database connection pool created successfully.")
                break
            except DBError as err:
                print(f"Attempt {i+1}: Error creating connection pool: {err}")
                if i == 4: raise err # 試了五次都失敗才拋出錯誤
                time.sleep(2) # 等待 2 秒後重試
    return connection_pool


def get_connection():
    """從連線池獲取連線"""
    try:
        pool = get_pool()
        return pool.get_connection()
    except DBError as err:
        print(f"Error getting connection from pool: {err}")
        raise err

# try:
#     connection_pool = MySQLConnectionPool(
#         pool_name="calendar_pool",
#         pool_size=10,
#         **DB_CONFIG
#     )
# except DBError as err:
#     print(f"Error creating connection pool: {err}")


# def get_connection():
#     '''
#     從連線池中獲取一個連線
#     '''
#     try:
#         return connection_pool.get_connection()
#     except DBError as err:
#         print(f"Error getting connection from pool: {err}")
#         raise err


def get_rows(sql, params=None):
    conn = get_connection()
    rows = []
    try:
        with conn.cursor(dictionary=True) as cur:
            cur.execute(sql, params or ())
            rows = cur.fetchall()
    finally:
        conn.close()

    return rows


def exec_sql(sql, params=None):
    conn = get_connection()
    try:
        with conn.cursor(dictionary=True) as cur:
            cur.execute(sql, params or ()) 
            conn.commit()
            return cur.rowcount
    finally:
        conn.close()


def get_system_settings(field):
    sql = '''
        SELECT Value FROM system_settings 
        WHERE
            StationNo = 0 AND
            Field = %s
        LIMIT 1
    '''
    rows = get_rows(sql, (field,))

    if not rows:
        return None

    return rows[0]['Value']
