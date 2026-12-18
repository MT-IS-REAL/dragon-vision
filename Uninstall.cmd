@echo off
setlocal DisableDelayedExpansion
set "NoDefaultCurrentDirectoryInExePath=1"
title Dragon Vision - Uninstall
"%SystemRoot%\System32\chcp.com" 65001 >nul
set "DV_NODE=node.exe"
set "DV_BUNDLED=%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe"
"%DV_NODE%" -e "const [a,b]=process.versions.node.split('.').map(Number);process.exit(a>22||a===22&&b>=13?0:1)" >nul 2>&1
if not errorlevel 1 goto ready
set "DV_NODE=%DV_BUNDLED%"
"%DV_NODE%" -e "const [a,b]=process.versions.node.split('.').map(Number);process.exit(a>22||a===22&&b>=13?0:1)" >nul 2>&1
if errorlevel 1 (
  echo Node.js 22.13+ required. https://nodejs.org/
  pause
  exit /b 1
)
:ready
"%DV_NODE%" "%~dp0setup\cli.mjs" uninstall "%~1"
set "dv_exit=%errorlevel%"
pause
exit /b %dv_exit%
