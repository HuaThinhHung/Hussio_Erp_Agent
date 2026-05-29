@echo off
title HUSSIO - Go tu dong chay
color 0E

set "STARTUP=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup"
set "LINK=%STARTUP%\HUSSIO ERP Agent.lnk"

echo.
if exist "%LINK%" (
    del "%LINK%" >nul 2>&1
    echo  [OK] Da go: app se KHONG con tu chay khi mo may.
    echo       Muon chay app: bam vao  start.bat
) else (
    echo  [i] Chua cai tu dong chay (khong co gi de go).
)
echo.
pause
