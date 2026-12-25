@echo off
title Focus Garden - Desktop App Blocker
echo Starting Focus Garden Desktop App Blocker...
python "%~dp0focus_blocker.py"
if errorlevel 1 (
  echo.
  echo Could not start Python. Please make sure Python 3 is installed and added to PATH.
  pause
)
