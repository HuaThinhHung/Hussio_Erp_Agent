@echo off
title HUSSIO ERP - Cai dat PM2 chay 24/7 (auto-start khi dang nhap)
color 0A
cd /d "%~dp0"

echo.
echo  ================================================
echo   HUSSIO ERP - CAI DAT PM2 (24/7 + tu khoi dong)
echo  ================================================
echo.

where node >nul 2>&1
if %errorlevel% neq 0 ( echo [LOI] Chua cai Node.js - https://nodejs.org & pause & exit /b 1 )

where pm2 >nul 2>&1
if %errorlevel% neq 0 (
  echo [Setup] Cai PM2 toan cuc...
  call npm install -g pm2
)

if not exist "logs" mkdir logs

echo.
echo [1/5] Dong app dang chay thu cong (giai phong cong 3000/3001)...
for /f "tokens=5" %%a in ('netstat -ano ^| findstr ":3001" ^| findstr "LISTENING"') do taskkill /PID %%a /F >nul 2>&1
for /f "tokens=5" %%a in ('netstat -ano ^| findstr ":3000" ^| findstr "LISTENING"') do taskkill /PID %%a /F >nul 2>&1

echo [2/5] Xoa tien trinh PM2 cu (neu co)...
call pm2 delete all >nul 2>&1

echo [3/5] Khoi dong backend + frontend qua PM2...
call pm2 start ecosystem.config.cjs
if errorlevel 1 ( echo [LOI] Khong start duoc PM2. Xem loi ben tren. & pause & exit /b 1 )

echo [4/5] Luu danh sach tien trinh (de tu bat lai sau reboot)...
call pm2 save

echo [5/5] Cai auto-start khi dang nhap Windows...
copy /Y "pm2-autostart.bat" "%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\hussio-pm2-autostart.bat" >nul
if errorlevel 1 (
  echo   [Canh bao] Khong chep duoc vao Startup. Lam thu cong - xem PM2-HUONG-DAN.md
) else (
  echo   -^> Da cai: tu chay "pm2 resurrect" moi khi dang nhap.
)

echo.
call pm2 list
echo.
echo  ================================================
echo   XONG. App chay 24/7 qua PM2.
echo   - Trang thai:   pm2 list
echo   - Xem log:      pm2 logs
echo   - Tat tam:      pm2 stop all   (hoac pm2-stop.bat)
echo.
echo   QUAN TRONG:
echo   - Giu may DANG NHAP (khong Sleep/Hibernate).
echo   - Thinh thoang dang nhap lai Q-ERP tren web de gia han phien.
echo   - Bat auto-login Windows de sau khi mat dien + reboot,
echo     may tu dang nhap -> PM2 tu len (xem PM2-HUONG-DAN.md).
echo  ================================================
echo.
pause >nul
