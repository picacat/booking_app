@echo off
rem 手動啟動用；正式建議用 NSSM 註冊成 Windows 服務（見 README）
cd /d C:\booking_app
call venv\Scripts\activate.bat
uvicorn app.main:app --host 127.0.0.1 --port 8001
