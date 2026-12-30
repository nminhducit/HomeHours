@echo off
rem HomeHours - dung may chu chi bang mot cu bam dup.
rem Tu cai Node.js neu thieu, roi chay deploy.mjs (deploy.mjs huong dan tung buoc).
chcp 65001 >nul
cd /d "%~dp0"

where node >nul 2>nul && goto run

echo Downloading and installing Node.js (it may ask for administrator rights - click Yes)...
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0install-node.ps1"
if errorlevel 1 goto manualinstall
set "PATH=%PATH%;C:\Program Files\nodejs"
where node >nul 2>nul || goto manualinstall

:run
node deploy.mjs
echo.
pause
exit /b

:manualinstall
echo.
echo Could not install Node.js automatically.
echo Install Node.js from https://nodejs.org, then double-click this file again.
echo.
pause
exit /b 1
