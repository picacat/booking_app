# app/main.py
import os
from pathlib import Path

from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.routes import (
    available, booking, clinic, inventory, notice,
    progress_summary, records, roster_mock, shifts,
)

load_dotenv()

# 專案根目錄（app/ 的上一層）
BASE_DIR = Path(__file__).resolve().parent.parent

app = FastAPI(title="網路預約掛號 API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # 正式環境由 nginx 同源代理，其實用不到；保留供開發
    allow_methods=["*"],
    allow_headers=["*"],
)

# API 路由（prefix 都在各 router 內：/api/v1/...）
app.include_router(records.router)
app.include_router(available.router)
app.include_router(shifts.router)
app.include_router(clinic.router)
app.include_router(booking.router)
app.include_router(notice.router)
app.include_router(progress_summary.router)
app.include_router(roster_mock.router)
app.include_router(inventory.router)


@app.get("/health")
def health():
    return {"status": "ok"}


@app.middleware("http")
async def no_cache_static(request, call_next):
    response = await call_next(request)
    ct = response.headers.get("content-type", "")
    if any(t in ct for t in ("text/html", "javascript", "text/css")):
        response.headers["Cache-Control"] = "no-cache"
    return response


# 正式環境靜態檔由 nginx 服務，FastAPI 不掛。
# 開發時不想開 nginx，可設 SERVE_STATIC=1 讓 uvicorn 直接送靜態檔。
if os.getenv("SERVE_STATIC") == "1":
    app.mount(
        "/",
        StaticFiles(directory=str(BASE_DIR / "static"), html=True),
        name="static",
    )
