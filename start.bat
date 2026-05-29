@echo off
title HUSSIO ERP Agent
color 0A
cd /d "%~dp0"

echo.
echo  ================================================
echo   HUSSIO ERP Agent — dang khoi dong...
echo  ================================================
echo.

:: ---- Kiem tra Node.js ----
where node >nul 2>&1
if %errorlevel% neq 0 (
    echo  [LOI] Chua cai Node.js. Tai tai: https://nodejs.org
    echo        Cai xong, chay lai file nay.
    pause
    exit /b 1
)

:: ---- Lan dau: tu cai thu vien (neu thieu) ----
if not exist "backend\node_modules" (
    echo  [Cai dat lan dau] Backend... ^(vai phut, chi 1 lan^)
    cmd /c "cd /d "%~dp0backend" && npm install"
)
if not exist "frontend\node_modules" (
    echo  [Cai dat lan dau] Frontend... ^(vai phut, chi 1 lan^)
    cmd /c "cd /d "%~dp0frontend" && npm install"
)

:: ---- Khoi dong 2 server (cua so thu nho) ----
echo  [1/2] Backend  (cong 3001)...
start "HUSSIO Backend" /min cmd /k "cd /d "%~dp0backend" && npm run dev"
timeout /t 3 /nobreak >nul

echo  [2/2] Frontend (cong 3000)...
start "HUSSIO Frontend" /min cmd /k "cd /d "%~dp0frontend" && npm run dev"
timeout /t 6 /nobreak >nul

:: ---- Lay dia chi IP noi bo (de may khac trong cong ty truy cap) ----
set "LANIP="
for /f "tokens=2 delims=:" %%a in ('ipconfig ^| findstr /c:"IPv4"') do if not defined LANIP set "LANIP=%%a"
set "LANIP=%LANIP: =%"

:: ---- Mo trinh duyet tren may nay ----
start "" "http://localhost:3000"

cls
echo.
echo  ================================================
echo   HUSSIO ERP Agent DANG CHAY
echo  ================================================
echo.
echo   - Tren may nay:            http://localhost:3000
if defined LANIP echo   - May/dien thoai khac:     http://%LANIP%:3000
echo.
echo   (Dung tat 2 cua so "HUSSIO Backend" va "HUSSIO Frontend"
echo    o thanh tac vu — do la server dang chay.)
echo.
echo   De TAT app: chay file  stop.bat
echo  ================================================
echo.
echo  Nhan phim bat ky de dong bang thong bao nay (app van chay)...
pause >nul
