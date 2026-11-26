@echo off
cd /d "%~dp0"
call npm run send
if errorlevel 1 pause
