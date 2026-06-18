@echo off
title Cai tunnel Cloudflare chay 24/7 - HUSSIO ERP

REM === Tu dong xin quyen Administrator neu chua co ===
net session >nul 2>&1
if %errorlevel% neq 0 (
  echo Dang xin quyen Administrator... Bam "Yes" o hop thoai hien ra.
  powershell -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)

echo ================================================
echo   CAI cloudflared THANH DICH VU CHAY 24/7
echo ================================================
echo.

set "CF=C:\Program Files (x86)\cloudflared\cloudflared.exe"
set "TOKFILE=C:\Users\huath\Hussio_Erp_Agent\backend\data\tunnel-token.txt"

if not exist "%CF%" ( echo [LOI] Khong tim thay cloudflared.exe & echo Cai lai bang: winget install Cloudflare.cloudflared & pause & exit /b 1 )
if not exist "%TOKFILE%" ( echo [LOI] Khong tim thay tunnel-token.txt & pause & exit /b 1 )

REM Doc token tu file
set /p TOKEN=<"%TOKFILE%"

echo [1/2] Dang cai dich vu cloudflared...
"%CF%" service install %TOKEN%

echo.
echo [2/2] Trang thai dich vu:
sc query cloudflared | findstr /i "STATE"

echo.
echo ================================================
echo  XONG. Thay "RUNNING" la tunnel da chay 24/7.
echo  Tu gio moi khi mo may tunnel tu len.
echo  (Nho cho app cong 3000-3001 cung chay - dung start-prod.bat)
echo ================================================
echo.
pause
