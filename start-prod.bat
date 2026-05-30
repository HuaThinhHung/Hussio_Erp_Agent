@echo off
title HUSSIO ERP - Che do PRODUCTION (de deploy len ten mien)
color 0A
cd /d "%~dp0"

echo.
echo  ================================================
echo   HUSSIO ERP - PRODUCTION (chay on dinh, nhanh)
echo  ================================================
echo.

where node >nul 2>&1
if %errorlevel% neq 0 ( echo [LOI] Chua cai Node.js - https://nodejs.org & pause & exit /b 1 )

if not exist "backend\node_modules"  ( echo [Setup] backend...  & cmd /c "cd /d "%~dp0backend" && npm install" )
if not exist "frontend\node_modules" ( echo [Setup] frontend... & cmd /c "cd /d "%~dp0frontend" && npm install" )

echo [1/4] Build backend (tsc)...
cmd /c "cd /d "%~dp0backend" && npm run build"
if errorlevel 1 ( echo [LOI] Build backend that bai. Dung start.bat ^(che do dev^) thay the. & pause & exit /b 1 )

echo [2/4] Build frontend (next build - vai phut)...
cmd /c "cd /d "%~dp0frontend" && npm run build"
if errorlevel 1 ( echo [LOI] Build frontend that bai. Dung start.bat ^(che do dev^) thay the. & pause & exit /b 1 )

echo [3/4] Chay Backend (production, cong 3001)...
start "HUSSIO Backend" /min cmd /k "cd /d "%~dp0backend" && npm start"
timeout /t 4 /nobreak >nul

echo [4/4] Chay Frontend (production, cong 3000)...
start "HUSSIO Frontend" /min cmd /k "cd /d "%~dp0frontend" && npm start"
timeout /t 6 /nobreak >nul

set "LANIP="
for /f "tokens=2 delims=:" %%a in ('ipconfig ^| findstr /c:"IPv4"') do if not defined LANIP set "LANIP=%%a"
set "LANIP=%LANIP: =%"

start "" "http://localhost:3000"
cls
echo.
echo  ================================================
echo   HUSSIO ERP DANG CHAY (PRODUCTION)
echo  ================================================
echo   - Tren may nay:        http://localhost:3000
if defined LANIP echo   - Trong cong ty (LAN): http://%LANIP%:3000
echo   - Ra internet:         qua Cloudflare Tunnel -^> q-erp.hussio-vn.com
echo.
echo   (Cloudflared chay nen rieng - xem TRIEN-KHAI-TEN-MIEN.md)
echo   De TAT: chay stop.bat
echo  ================================================
echo.
echo  Nhan phim bat ky de dong bang nay (app van chay)...
pause >nul
