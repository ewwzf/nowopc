@echo off
chcp 65001 >nul
cd /d "%~dp0"
if not exist ".env" (
  copy /Y ".env.example" ".env" >nul
  echo.
  echo 已创建 .env，请先填入各厂商的 API Key，再重新运行本文件。
  echo 文件位置：%cd%\.env
  echo.
  pause
  exit /b 0
)
echo.
echo 正在启动 NOWOPC AI 用量同步服务...
echo 关闭这个窗口即可停止服务。
echo.
node server.js
if errorlevel 1 pause
