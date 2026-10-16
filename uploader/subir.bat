@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Galeria en vivo - subida
echo.
echo   GALERIA EN VIVO
echo   ---------------
set /p EVENTO=  Codigo del evento (lo ves en el panel):
set /p CARPETA=  Arrastra aca la carpeta de las fotos y Enter:
set CARPETA=%CARPETA:"=%
echo.
node subir.mjs --evento %EVENTO% --carpeta "%CARPETA%"
pause
