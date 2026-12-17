@echo off
setlocal
pushd "%~dp0"
node server/start.js --open
if errorlevel 1 pause
popd
