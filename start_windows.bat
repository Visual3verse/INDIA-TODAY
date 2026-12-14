@echo off
cd /d %~dp0
echo Starting Social Scorecard (needs Docker Desktop running)...
docker compose up -d --build
if errorlevel 1 (
  echo.
  echo Could not start. Is Docker Desktop open?
  pause
  exit /b 1
)
start "" http://localhost:8080
