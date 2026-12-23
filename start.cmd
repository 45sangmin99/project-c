@echo off
setlocal
set "APP=%~dp0launch.mjs"
if not exist "%APP%" set "APP=%USERPROFILE%\Documents\GitHub\project-c\launch.mjs"
set "NODE=%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe"
if not exist "%NODE%" set "NODE=node.exe"
if /I "%~1"=="--no-browser" (
  "%NODE%" "%APP%" --no-browser
) else (
  "%NODE%" "%APP%"
)
if errorlevel 1 (
  echo Check that Node.js 22 or later is installed and project-c is on LJM-branch.
  if /I not "%~1"=="--no-browser" pause
  exit /b 1
)
endlocal
