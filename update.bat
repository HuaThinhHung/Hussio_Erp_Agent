@echo off
title HUSSIO ERP - Cap nhat code moi tu GitHub
color 0A
cd /d "%~dp0"

echo.
echo  ================================================
echo   CAP NHAT CODE MOI (keo tu GitHub ve)
echo  ================================================
echo.

where git >nul 2>&1
if %errorlevel% neq 0 ( echo [LOI] Chua cai Git - https://git-scm.com & pause & exit /b 1 )

echo [1/3] Keo code moi nhat (git pull)...
git pull
if errorlevel 1 (
  echo.
  echo  [LOI] git pull that bai. Co the do:
  echo    - Mat ket noi mang, hoac
  echo    - Co sua code TREN MAY NAY chua commit ^(xung dot^).
  echo  Lien he nguoi phat trien neu khong ro.
  pause
  exit /b 1
)

echo.
echo [2/3] Cap nhat thu vien neu co thay doi...
cmd /c "cd /d "%~dp0backend"  && npm install"
cmd /c "cd /d "%~dp0frontend" && npm install"

echo.
echo [3/3] XONG. App o che do dev se TU NAP LAI code moi (vai giay).
echo.
echo   Neu giao dien chua doi sau 1 phut:
echo     chay  stop.bat  roi  start.bat
echo.
pause
