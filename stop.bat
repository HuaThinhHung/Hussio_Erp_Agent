@echo off
title HUSSIO ERP Agent — Stop
echo.
echo [STOP] Dang tat tat ca server HUSSIO ERP Agent...
echo.

:: Tắt process đang chạy trên port 3001 (backend)
for /f "tokens=5" %%a in ('netstat -ano ^| findstr ":3001"') do (
    taskkill /PID %%a /F >nul 2>&1
)

:: Tắt process đang chạy trên port 3000 (frontend)
for /f "tokens=5" %%a in ('netstat -ano ^| findstr ":3000"') do (
    taskkill /PID %%a /F >nul 2>&1
)

echo [OK] Da tat Backend (port 3001)
echo [OK] Da tat Frontend (port 3000)
echo.
echo Nhan phim bat ky de dong...
pause >nul
