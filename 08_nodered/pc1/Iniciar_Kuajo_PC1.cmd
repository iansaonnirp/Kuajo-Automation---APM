@echo off
setlocal
set "KUAJO_NODE_HOME=%LOCALAPPDATA%\Programs\Node-RED\node-v24.22.3-win-x64"
set "KUAJO_NODE=node.exe"
set "KUAJO_NPM=npm.cmd"
if exist "%KUAJO_NODE_HOME%\node.exe" set "KUAJO_NODE=%KUAJO_NODE_HOME%\node.exe"
if exist "%KUAJO_NODE_HOME%\npm.cmd" set "KUAJO_NPM=%KUAJO_NODE_HOME%\npm.cmd"
if not exist "%~dp0node_modules\aedes\package.json" (
    call "%KUAJO_NPM%" ci --prefix "%~dp0." --no-audit --no-fund
    if errorlevel 1 exit /b 1
)
"%KUAJO_NODE%" "%~dp0iniciar.cjs" nx
exit /b %errorlevel%
