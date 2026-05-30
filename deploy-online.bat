@echo off
title HUSSIO - Dua app len internet (tu gui link vao Telegram)
color 0A
cd /d "%~dp0"

echo.
echo  ================================================
echo   Dua HUSSIO ERP LEN INTERNET
echo  ================================================
echo.
echo  - Yeu cau: app DANG CHAY (start.bat hoac start-prod.bat).
echo  - Giu cua so nay mo. DONG = tat link.
echo  - Link se TU DONG gui vao Telegram (sep + nhom).
echo.

where node >nul 2>&1
if %errorlevel% neq 0 ( echo [LOI] Chua cai Node.js - https://nodejs.org & pause & exit /b 1 )

node deploy-online.cjs

echo.
echo  Link da dong. Nhan phim bat ky de thoat...
pause >nul
