@echo off
title HUSSIO - Cai tu dong chay khi mo may
color 0B
cd /d "%~dp0"

set "STARTUP=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup"
set "TARGET=%~dp0start.bat"
set "LINK=%STARTUP%\HUSSIO ERP Agent.lnk"

echo.
echo  Dang cai dat: app se TU DONG CHAY moi khi dang nhap Windows.
echo.

powershell -NoProfile -Command "$ws=New-Object -ComObject WScript.Shell; $sc=$ws.CreateShortcut('%LINK%'); $sc.TargetPath='%TARGET%'; $sc.WorkingDirectory='%~dp0'; $sc.WindowStyle=7; $sc.Description='HUSSIO ERP Agent'; $sc.Save()"

if exist "%LINK%" (
    echo  [OK] Da cai xong.
    echo       Tu lan mo may sau, HUSSIO ERP Agent se tu chay.
    echo.
    echo       Muon go bo: chay file  go-tu-dong-chay.bat
) else (
    echo  [LOI] Khong tao duoc shortcut. Thu chay lai bang quyen Admin.
)
echo.
pause
