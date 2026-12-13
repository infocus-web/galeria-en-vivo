#!/bin/bash
# Lo corre GitHub Actions en una Mac (probar-mac.yml): instala el .pkg como lo haria un usuario y pasa fotos
# de prueba por el Python del plugin (probar_mac.py). No abre Lightroom: eso hay que probarlo en una Mac real.
#   bash probar-mac.sh AfterRAW-Instalador.pkg
set -u
AQUI="$(cd "$(dirname "$0")" && pwd)"
RAIZ="$(cd "$AQUI/../../.." && pwd)"
PKG="$1"
MAL=0
USUARIO="$(stat -f%Su /dev/console)"
[ -z "$USUARIO" ] || [ "$USUARIO" = root ] && USUARIO="$(id -un)"
CASA="$(dscl . -read "/Users/$USUARIO" NFSHomeDirectory | awk '{print $2}')"
echo "Mac $(sw_vers -productVersion) $(uname -m), usuario $USUARIO"

sudo installer -pkg "$PKG" -target /
R=$?
LOG="/Library/Application Support/AfterRAW/instalacion.log"
sudo cat "$LOG"
echo "::notice::instalacion: $(sudo tail -c 800 "$LOG" | tr '\n' ' ')"
[ $R -eq 0 ] || { echo "::error::FALLA: el instalador termino con error $R"; exit 1; }
sudo grep -q '^Listo' "$LOG" || { echo "::error::FALLA: la instalacion no llego al final"; exit 1; }
if sudo grep -q 'sin MediaPipe' "$LOG"; then echo "::error::FALLA: se instalo sin MediaPipe (sin ojos cerrados ni poses)"; MAL=1; fi

PLUGIN="$CASA/Library/Application Support/Adobe/Lightroom/Modules/AfterRAW.lrplugin"
[ -f "$PLUGIN/Info.lua" ] || { echo "::error::FALLA: el plugin no quedo en $PLUGIN"; exit 1; }
grep -o 'major = [0-9]*, minor = [0-9]*' "$PLUGIN/Info.lua"
[ "$(stat -f%Su "$PLUGIN")" = "$USUARIO" ] || { echo "::error::FALLA: el plugin quedo a nombre de $(stat -f%Su "$PLUGIN")"; MAL=1; }
PY="$(cat "$PLUGIN/python.txt")"
[ -x "$PY" ] || { echo "::error::FALLA: no esta el Python del plugin ($PY)"; exit 1; }

# fotos de prueba: las del portfolio publico de la web (una cara, grupos de 2 a 8) y un RAW de muestra de rawpy
FOTOS="$(mktemp -d)"
for f in 03af11d3-038a-4b06-95d4-8780f0cbbcfb 2e5eb3c8-442e-482b-954d-09c1aebba57a 318b7cbe-4b3e-4031-8eaa-b2d058f4b2da \
         c3a02e41-a041-4993-b97d-79a29595a076 f4f807df-f496-45ae-b218-cb81b2126cae; do
    cp "$RAIZ/public/portfolio/pablo-alderete/$f.jpg" "$FOTOS/"
done
curl -fsSL --retry 3 -o "$FOTOS/muestra.NEF" https://github.com/letmaik/rawpy/raw/main/test/iss030e122639.NEF ||
    { echo "aviso: no pude bajar el RAW de muestra, pruebo solo con JPG"; rm -f "$FOTOS/muestra.NEF"; }

sudo -u "$USUARIO" "$PY" "$AQUI/probar_mac.py" "$PLUGIN" "$FOTOS" || MAL=1
exit $MAL
