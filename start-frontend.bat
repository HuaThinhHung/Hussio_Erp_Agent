@echo off
REM Chay frontend (Next.js) nghe ca IPv4+IPv6, tu khoi dong lai neu thoat
set "PATH=C:\Program Files\nodejs;%PATH%"
cd /d "C:\Users\huath\Hussio_Erp_Agent\frontend"
:loop
call npm run dev
timeout /t 5 /nobreak >nul
goto loop
