@echo off
rem HomeHours - dung may chu chi bang mot cu bam dup.
rem Tu cai Node.js neu thieu, roi chay deploy.mjs (deploy.mjs huong dan tung buoc).
chcp 65001 >nul
cd /d "%~dp0"

where node >nul 2>nul && goto run

where winget >nul 2>nul || goto nowinget
echo Dang cai Node.js (co the hoi quyen admin - bam Yes)...
winget install -e --id OpenJS.NodeJS.LTS --accept-source-agreements --accept-package-agreements
set "PATH=%PATH%;C:\Program Files\nodejs"
where node >nul 2>nul || goto nonode

:run
node deploy.mjs
echo.
pause
exit /b

:nowinget
echo.
echo May chua co Node.js va cung chua co winget de cai tu dong.
echo Hay cai Node.js tai https://nodejs.org roi bam dup lai file nay.
echo.
pause
exit /b 1

:nonode
echo.
echo Da cai Node.js nhung chua nhan ra ngay. Hay khoi dong lai may roi bam dup lai file nay.
echo.
pause
exit /b 1
