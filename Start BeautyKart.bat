@echo off
setlocal
cd /d "%~dp0"

set "NODE_EXE=%ProgramFiles%\nodejs\node.exe"
if exist "%NODE_EXE%" goto run

for /f "delims=" %%N in ('where node 2^>nul') do (
  set "NODE_EXE=%%N"
  goto run
)

echo Node.js was not found. Install Node.js 22 LTS from https://nodejs.org/ then run this file again.
pause
exit /b 1

:run
start "" "http://localhost:3000"
"%NODE_EXE%" server.js
pause
