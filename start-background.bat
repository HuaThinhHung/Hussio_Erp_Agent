@echo off
REM ============================================================
REM HUSSIO ERP — Khoi dong nen (khong can terminal)
REM Su dung: double-click file nay, hoac Windows tu chay khi login
REM ============================================================

REM Neu backend/frontend dang chay roi thi dung lai truoc
for /f "tokens=5" %%a in ('netstat -ano ^| findstr :3001.*LISTEN 2^>nul') do taskkill /PID %%a /F >nul 2>&1
for /f "tokens=5" %%a in ('netstat -ano ^| findstr :3000.*LISTEN 2^>nul') do taskkill /PID %%a /F >nul 2>&1
timeout /t 2 /nobreak >nul

REM Start backend (compiled JS - khong can terminal)
start "" /B node "D:\Du_An\hussio-erp-agent\backend\dist\server.js" >> "D:\Du_An\hussio-erp-agent\logs\backend.log" 2>&1

REM Cho backend len truoc
timeout /t 5 /nobreak >nul

REM Start frontend (Next.js production - da build san)
start "" /B node "D:\Du_An\hussio-erp-agent\frontend\node_modules\next\dist\bin\next" start -p 3000 >> "D:\Du_An\hussio-erp-agent\logs\frontend.log" 2>&1

echo HUSSIO ERP dang chay nen. Co the dong cua so nay.
