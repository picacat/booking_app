@echo off
chcp 65001 >nul
cd /d C:\booking_app

net session >nul 2>&1
if %errorlevel% neq 0 (
    echo [錯誤] 請按右鍵「以系統管理員身分執行」
    pause & exit /b 1
)
if not exist update.zip (
    echo [錯誤] 找不到 C:\booking_app\update.zip
    pause & exit /b 1
)

for /f %%i in ('powershell -NoProfile -Command "Get-Date -Format yyyyMMdd_HHmmss"') do set TS=%%i
if not exist backup mkdir backup

echo ====== 1. 備份目前的 app 與 static ======
tar -a -cf backup\before_%TS%.zip app static
echo 備份完成：backup\before_%TS%.zip

echo ====== 2. 解壓縮覆蓋 ======
tar -xf update.zip
if %errorlevel% neq 0 (
    echo [錯誤] 解壓縮失敗，未重啟服務
    pause & exit /b 1
)

echo ====== 3. 重啟 Booking 服務 ======
nssm.exe restart Booking
timeout /t 3 /nobreak >nul
nssm.exe status Booking

echo ====== 4. 驗證 ======
curl -s http://127.0.0.1:8080/health
echo.
findstr /c:"first_visit" static\js\api.js >nul && echo [OK] api.js 是新版 || echo [警告] api.js 不是新版
findstr /c:"resolve_patient" app\utils.py >nul && echo [OK] utils.py 是新版 || echo [警告] utils.py 不是新版

ren update.zip update_done_%TS%.zip
echo.
echo 完成。請在瀏覽器按 Ctrl+F5 重新整理後測試。
pause

