@echo off
chcp 65001 >nul
node "%~dp0open-studio.cjs"
if errorlevel 1 (
  echo.
  pause
)
