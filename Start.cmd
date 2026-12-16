@echo off
setlocal EnableExtensions DisableDelayedExpansion
set "PYTHONUTF8=1"
set "LOFT_OPTION="
if /I "%~1"=="--no-open" set "LOFT_OPTION=--no-open"
if exist "%~dp0runtime\python.exe" (
    "%~dp0runtime\python.exe" -B "%~dp0launch.py" %LOFT_OPTION%
    goto :finished
)
py -3 -I -c "import sys; sys.exit(sys.version_info < (3, 10))" >nul 2>&1
if not errorlevel 1 (
    py -3 -B "%~dp0launch.py" %LOFT_OPTION%
    goto :finished
)
python -I -c "import sys; sys.exit(sys.version_info < (3, 10))" >nul 2>&1
if not errorlevel 1 (
    python -B "%~dp0launch.py" %LOFT_OPTION%
    goto :finished
)
echo Agent Loft needs Python 3.10 or newer. Install Python from python.org with the launcher or PATH enabled.
pause
exit /b 1
:finished
if errorlevel 1 (
    pause
    exit /b 1
)
exit /b 0
