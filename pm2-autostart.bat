@echo off
rem ============================================================
rem  HUSSIO ERP - Tu dong bat lai PM2 khi DANG NHAP Windows.
rem  File nay duoc pm2-setup.bat chep vao thu muc Startup.
rem  Chay trong PHIEN NGUOI DUNG (de Playwright mo duoc Chrome that
rem  cho viec quet Q-ERP). KHONG cai dang Windows Service/SYSTEM.
rem ============================================================
call pm2 resurrect
