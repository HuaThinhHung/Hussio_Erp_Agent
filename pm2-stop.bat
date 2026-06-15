@echo off
title HUSSIO ERP - Tam dung PM2
cd /d "%~dp0"
echo Tam dung backend + frontend (PM2)...
call pm2 stop all
echo.
echo Da dung tam thoi.
echo  - Chay lai ngay:        pm2 start all   (hoac khoi dong lai may)
echo  - XOA hoan toan khoi PM2: pm2 delete all
echo.
echo Luu y: neu muon app KHONG tu len sau reboot, sau khi dung hay chay:
echo        pm2 save
echo.
pause >nul
