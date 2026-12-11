#!/bin/bash
# Arma AfterRAW-Instalador.exe (Windows) desde Linux, con NSIS (apt install nsis).
# Mete adentro del plugin un Python 3.12 completo con todos los paquetes: el usuario no baja nada.
# Uso: bash construir-exe.sh [version]
set -euo pipefail
export LANG=C.UTF-8 LC_ALL=C.UTF-8  # sin esto makensis se cae con los nombres con eñe
cd "$(dirname "$0")"
VERSION="${1:-1.0.0}"
T="${TMPDIR:-/tmp}/after-raw-exe"; rm -rf "$T"; mkdir -p "$T/whl"
curl -fsSL -o "$T/python.nupkg" https://api.nuget.org/v3-flatcontainer/python/3.12.10/python.3.12.10.nupkg
(cd "$T" && unzip -q python.nupkg 'tools/*')
P="pip download -q --only-binary=:all: --platform win_amd64 --python-version 3.12 --implementation cp --abi cp312 --abi abi3 --abi none -d $T/whl"
$P -r ../requirements.txt matplotlib
$P --no-deps mediapipe==1.3.0 absl-py flatbuffers sounddevice
$P cffi pycparser
# ventana noche (app/app.py): pywebview + pythonnet (WebView2 de Windows). proxy_tools solo sale como .tar.gz:
# se arma la rueda aparte (es Python puro).
$P --no-deps pywebview==6.2.1 pythonnet==3.2.1 clr_loader==0.3.1 bottle typing_extensions
pip wheel -q --no-deps proxy_tools==0.1.0 -w "$T/whl"
pip install -q --no-deps --no-compile --target "$T/site" --platform win_amd64 --python-version 3.12 --implementation cp --only-binary=:all: "$T"/whl/*.whl
rm -rf "$T/site/bin" "$T/site/share"; find "$T/site" -maxdepth 1 -name '*.whl' -delete
find "$T/site" -type d \( -name tests -o -name test \) -prune -exec rm -rf {} +
rm -rf "$T/tools/Lib/test" "$T/tools/Lib/idlelib" "$T/tools/Lib/tkinter" "$T/tools/Lib/turtledemo" "$T/tools/include" "$T/tools/libs"
cp -r "$T/site/." "$T/tools/Lib/site-packages/"
rm -rf payload; mkdir -p payload
cp -r ../plugin/AfterRAW.lrplugin payload/
cp -r ../plugin/presets payload/
rm -f payload/AfterRAW.lrplugin/python.txt
cp -r "$T/tools" payload/AfterRAW.lrplugin/python
KB=$(du -sk payload | cut -f1)
makensis -V2 -DVERSION="$VERSION" -DTAMANO_KB="$KB" after-raw.nsi
mkdir -p salida && mv AfterRAW-Instalador.exe salida/
rm -rf payload
ls -la salida
