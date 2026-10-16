@echo off
REM Configura graphify en este repo (correr una vez, desde la raiz del proyecto)
cd /d "%~dp0\.."
graphify extract . --code-only
graphify cluster-only . --no-label
graphify claude install
graphify hook install
pause
