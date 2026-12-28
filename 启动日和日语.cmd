@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo 请先安装 Node.js 22.13 或 24 LTS，再启动日和日语。
  pause
  exit /b 1
)
node scripts\launcher.mjs
if errorlevel 1 pause
