@echo off
setlocal
cd /d "%~dp0"
where npm.cmd >nul 2>&1
if errorlevel 1 (
    echo Node.js with npm is required to launch from the source bundle.
    pause
    exit /b 1
)
if not exist "node_modules\electron\dist\electron.exe" (
    call npm.cmd ci
    if errorlevel 1 (
        echo Electron installation failed.
        pause
        exit /b 1
    )
)
call npm.cmd start
if errorlevel 1 pause
