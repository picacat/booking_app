@echo off
chcp 65001 >nul
cd /d C:\booking_app

rem ====== 需要系統管理員權限,先檢查 ======
net session >nul 2>&1
if %errorlevel% neq 0 (
    echo [錯誤] 請在此檔案上按右鍵「以系統管理員身分執行」
    pause
    exit /b 1
)

echo ====== 準備工作 ======
if not exist logs mkdir logs

rem 停掉手動開的 nginx(若有),避免與服務版搶 8080
nginx\nginx.exe -s stop >nul 2>&1

rem 移除舊服務(若有),讓本檔可重複執行
nssm.exe stop Booking >nul 2>&1
nssm.exe remove Booking confirm >nul 2>&1
nssm.exe stop Nginx >nul 2>&1
nssm.exe remove Nginx confirm >nul 2>&1

echo ====== 安裝 Booking 服務 (FastAPI/uvicorn) ======
nssm.exe install Booking C:\booking_app\python64\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8001
nssm.exe set Booking AppDirectory C:\booking_app
nssm.exe set Booking AppStdout C:\booking_app\logs\booking.log
nssm.exe set Booking AppStderr C:\booking_app\logs\booking.err.log
nssm.exe set Booking Description 網路預約掛號系統 API

echo ====== 安裝 Nginx 服務 ======
nssm.exe install Nginx C:\booking_app\nginx\nginx.exe
nssm.exe set Nginx AppDirectory C:\booking_app\nginx
nssm.exe set Nginx AppStdout C:\booking_app\logs\nginx.log
nssm.exe set Nginx AppStderr C:\booking_app\logs\nginx.err.log
nssm.exe set Nginx Description 網路預約掛號系統 Web 伺服器

echo ====== 啟動 ======
nssm.exe start Booking
nssm.exe start Nginx

echo ====== 狀態(兩個都應為 SERVICE_RUNNING) ======
nssm.exe status Booking
nssm.exe status Nginx

echo.
echo 完成。請開瀏覽器驗證: http://localhost:8080/health
pause