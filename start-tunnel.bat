@echo off
REM ============================================================
REM Chay Cloudflare tunnel cho erp.hussio-vn.com (khong can Admin)
REM Tu khoi dong lai neu cloudflared bi thoat.
REM ============================================================
set "CF=C:\Program Files (x86)\cloudflared\cloudflared.exe"
set /p TOKEN=<"C:\Users\huath\Hussio_Erp_Agent\backend\data\tunnel-token.txt"

:loop
"%CF%" tunnel run --token %TOKEN%
REM Neu cloudflared thoat (mat mang/loi) -> cho 5s roi chay lai
timeout /t 5 /nobreak >nul
goto loop
