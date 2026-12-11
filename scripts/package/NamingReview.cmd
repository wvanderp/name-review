@echo off
rem Starts C# Naming Review on http://127.0.0.1:3000 and opens it in the default browser.
rem Requires Git and the .NET 10 SDK on the PATH.
setlocal
cd /d "%~dp0"
where git >nul 2>nul || echo WARNING: git was not found on the PATH.
where dotnet >nul 2>nul || echo WARNING: dotnet was not found on the PATH. Install the .NET 10 SDK.
"%~dp0node\node.exe" "%~dp0launch.mjs"
if errorlevel 1 pause
