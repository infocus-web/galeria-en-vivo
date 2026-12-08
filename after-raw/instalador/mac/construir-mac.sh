#!/bin/bash
# Arma AfterRAW-Instalador.pkg en una Mac (lo corre GitHub Actions: .github/workflows/instalador-mac.yml).
# Uso: bash construir-mac.sh <version>
set -euo pipefail
cd "$(dirname "$0")"
VERSION="${1:-1.0.0}"
TMP="$(mktemp -d)"
# Python independiente (python-build-standalone), ultima version 3.12, para Apple Silicon e Intel
rel="$(curl -fsSL -H "Authorization: Bearer ${GH_TOKEN:-}" https://api.github.com/repos/astral-sh/python-build-standalone/releases/latest)"
url() { echo "$rel" | python3 -c "import json,sys,re; a=[x['browser_download_url'] for x in json.load(sys.stdin)['assets'] if re.match(r'cpython-3\.12\.\d+\+\d+-$1-apple-darwin-install_only\.tar\.gz$', x['name'])]; print(a[0])"; }
URL_ARM="$(url aarch64)"; URL_INTEL="$(url x86_64)"
echo "Python: $URL_ARM / $URL_INTEL"
# contenido: plugin + presets + requisitos, en /Library/Application Support/AfterRAW/paquete
mkdir -p "$TMP/raiz/paquete" "$TMP/scripts" "$TMP/recursos"
cp -R ../plugin/AfterRAW.lrplugin "$TMP/raiz/paquete/"
rm -rf "$TMP/raiz/paquete/AfterRAW.lrplugin/python"
cp -R ../plugin/presets "$TMP/raiz/paquete/"
cp ../requirements.txt ../requirements-intel.txt "$TMP/raiz/paquete/"
sed -e "s|__URL_PY_ARM__|$URL_ARM|" -e "s|__URL_PY_INTEL__|$URL_INTEL|" scripts/postinstall > "$TMP/scripts/postinstall"
chmod +x "$TMP/scripts/postinstall"
cp recursos/* "$TMP/recursos/"
pkgbuild --root "$TMP/raiz" --install-location "/Library/Application Support/AfterRAW" \
    --scripts "$TMP/scripts" --identifier com.afterraw.plugin --version "$VERSION" "$TMP/after-raw-plugin.pkg"
sed "s/__VERSION__/$VERSION/" Distribution.xml > "$TMP/Distribution.xml"
productbuild --distribution "$TMP/Distribution.xml" --resources "$TMP/recursos" --package-path "$TMP" \
    "salida/AfterRAW-Instalador.pkg"
ls -la salida
