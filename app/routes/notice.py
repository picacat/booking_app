# routers/notice.py
from typing import Optional

from fastapi import APIRouter
from pydantic import BaseModel
from app import db

router = APIRouter(prefix="/api/v1", tags=["notice"])


class Notice(BaseModel):
    """公告"""
    id: str                   # 公告識別（改它就會再次顯示）
    title: Optional[str] = "提醒"
    message: Optional[str] = ""   # ⚠ 留空字串 → 前端不彈窗
    html: bool = True
    once: bool = False             # True=顯示一次；False=每次顯示


@router.get("/notice", response_model=Notice)
def get_notice():
    """回傳公告"""
    message = ''
    sql = 'SELECT Title FROM bulletin ORDER BY BulletinKey'
    rows = db.get_rows(sql)

    if rows:
        # 🚨 注意：這裡移除了 html.escape()，允許 Title 包含 HTML 標記。
        # 🚨 風險提醒：這會使 API 暴露於 XSS 攻擊的風險。必須確保
        #             資料庫中 bulletin.Title 的內容只由信任的管理後台寫入，
        #             且該後台必須有足夠的 HTML 清理 (Sanitization) 機制。
        list_items = [f"<li>{row['Title']}</li>" for row in rows] 
        message = f"<ul>{''.join(list_items)}</ul>"
    else:
        message = ""

    return Notice(
        id="2025-10-26-a",
        title="公告",
        message=message,
        html=True,
        once=False,
    )
