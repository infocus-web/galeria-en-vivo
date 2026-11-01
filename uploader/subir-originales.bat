@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Galeria en vivo - completar originales
echo.
echo   GALERIA EN VIVO - COMPLETAR ORIGINALES
echo   Para eventos ya subidos: manda a Drive los originales que faltan.
echo   No publica fotos nuevas ni toca la galeria.
echo   ---------------
set /p EVENTO=  Codigo del evento (lo ves en el panel):
set /p CARPETA=  Arrastra aca la carpeta de las fotos y Enter:
set CARPETA=%CARPETA:"=%
echo.
node subir.mjs --evento %EVENTO% --carpeta "%CARPETA%" --solo-originales
pause
