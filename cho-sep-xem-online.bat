@echo off
title HUSSIO - Tao link online cho sep xem (tam thoi)
color 0B
cd /d "%~dp0"

echo.
echo  ================================================
echo   Tao LINK CONG KHAI tam thoi cho HUSSIO ERP
echo  ================================================
echo.
echo  - Yeu cau: app DANG CHAY (chay start.bat truoc).
echo  - Giu cua so nay mo. DONG cua so = tat link.
echo.
echo  Doi vai giay se hien dong:
echo      https://....trycloudflare.com
echo  Copy link do gui cho sep. Sep mo link -^> dang nhap (mat khau app) -^> xem.
echo.
echo  (Lan dau se tai cloudflared ~vai chuc MB, hoi lau mot chut.)
echo  ================================================
echo.

npx -y cloudflared tunnel --url http://localhost:3000

echo.
echo  Link da dong. Nhan phim bat ky de thoat...
pause >nul
