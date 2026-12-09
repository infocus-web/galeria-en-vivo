"""Copiar estilo de una foto: mira un JPG de referencia y arma un ajuste preestablecido con su "clima".

Copia lo general (curva de tonos, contraste, color de sombras / medios tonos / luces, saturacion y el
color de cada tono: rojos, naranjas (piel), verdes, azules...). No copia balance de blancos ni exposicion
(eso lo sigue poniendo After RAW foto por foto), ni mascaras ni retoques puntuales.

Uso: python copiar_estilo.py <foto.jpg> <nombre> <carpeta_estilos> <carpeta_camera_raw_settings>
  - escribe <carpeta_camera_raw_settings>/<nombre>.xmp  (Lightroom lo muestra en el grupo "After RAW - Copiados"
    despues de reiniciarlo)
  - escribe <carpeta_estilos>/<nombre>.txt  (los mismos ajustes, para que el plugin los use enseguida)
Imprime "ESTILO<tab>nombre<tab>ruta_xmp" o "ERROR<tab>mensaje".
"""
import colorsys
import math
import os
import re
import sys
import uuid

import numpy as np

GRUPO = "After RAW - Copiados"

# Como se reparten los tonos en una foto "comun" bien expuesta (0-255), para comparar con la referencia.
PERCENTILES = [1, 5, 25, 50, 75, 95, 99]
BASE_TONOS = [8, 22, 72, 120, 168, 226, 246]
FUERZA_CURVA = 0.65          # 1 = copia la curva entera; menos = mas suave
BASE_SATURACION = 0.33       # saturacion media de una foto comun

# Centros de los 8 tonos de Lightroom (en grados del circulo de color)
BANDAS = [("Red", 0), ("Orange", 30), ("Yellow", 60), ("Green", 120), ("Aqua", 180),
          ("Blue", 240), ("Purple", 270), ("Magenta", 300)]


class Problema(Exception):
    pass


def leer_imagen(ruta):
    import cv2
    datos = np.fromfile(ruta, dtype=np.uint8)  # asi anda con acentos en la ruta (Windows)
    img = cv2.imdecode(datos, cv2.IMREAD_COLOR)
    if img is None:
        raise Problema("No pude abrir esa foto. Elegí un JPG (o PNG).")
    h, w = img.shape[:2]
    escala = 600 / max(h, w)
    if escala < 1:
        img = cv2.resize(img, (int(w * escala), int(h * escala)), interpolation=cv2.INTER_AREA)
    rgb = img[:, :, ::-1].astype(np.float32) / 255.0
    if rgb.std() < 0.01:
        raise Problema("Esa foto es casi de un solo color: no hay estilo para copiar.")
    return rgb


def _limitar(v, lo, hi):
    return float(max(lo, min(hi, v)))


def curva(lum255):
    """Puntos de la curva de tonos: lleva los tonos de una foto comun a como estan en la referencia."""
    ref = np.percentile(lum255, PERCENTILES)
    puntos = [(0.0, _limitar(np.percentile(lum255, 0.2) * FUERZA_CURVA, 0, 60))]  # negros lavados
    for b, r in zip(BASE_TONOS, ref):
        puntos.append((float(b), b + FUERZA_CURVA * (float(r) - b)))
    puntos.append((255.0, 255 - FUERZA_CURVA * (255 - _limitar(np.percentile(lum255, 99.8), 195, 255))))
    salida, ultimo = [], -1.0
    for x, y in puntos:
        y = _limitar(round(y), 0, 255)
        if y <= ultimo:            # la curva siempre sube
            y = min(255.0, ultimo + 1)
        salida.append((int(round(x)), int(y)))
        ultimo = y
    return salida


def color_de_zona(rgb, mascara):
    """Tono (0-360) y fuerza (0-1) del color promedio de una zona."""
    if mascara.sum() < 50:
        return 0.0, 0.0
    m = rgb[mascara].mean(axis=0)
    h, s, _ = colorsys.rgb_to_hsv(*m)
    return h * 360.0, s


def ajustes(rgb):
    lum = 0.2126 * rgb[..., 0] + 0.7152 * rgb[..., 1] + 0.0722 * rgb[..., 2]
    lum255 = lum * 255
    a = {}

    # 1. curva de tonos (contraste, negros lavados, luces suaves)
    a["ToneCurvePV2012"] = curva(lum255)

    # 2. color de sombras, medios tonos y luces (Gradacion de color)
    for nombre, mascara, tope in (("Shadow", lum < 0.30, 25), ("Midtone", (lum >= 0.30) & (lum < 0.70), 12),
                                  ("Highlight", lum >= 0.70, 25)):
        h, s = color_de_zona(rgb, mascara)
        sat = _limitar((s - 0.06) * 100, 0, tope)   # un poquito de color es normal: no se cuenta
        a[f"ColorGrade{nombre}Hue"] = int(round(h)) % 360
        a[f"ColorGrade{nombre}Sat"] = int(round(sat))

    # 3. saturacion general
    mx, mn = rgb.max(axis=2), rgb.min(axis=2)
    sat = np.where(mx > 1e-4, (mx - mn) / np.maximum(mx, 1e-4), 0)
    visibles = mx > 0.12
    s_media = float(sat[visibles].mean()) if visibles.any() else BASE_SATURACION
    cambio = (s_media / BASE_SATURACION - 1)
    a["Saturation"] = int(round(_limitar(cambio * 35, -50, 25)))
    a["Vibrance"] = int(round(_limitar(cambio * 25, -30, 25)))

    # 4. color de cada tono (HSL): cuanto mas o menos saturado y claro esta cada tono que el promedio
    import cv2
    hsv = cv2.cvtColor(rgb, cv2.COLOR_RGB2HSV)  # H en 0-360 para float
    H, S, V = hsv[..., 0], hsv[..., 1], hsv[..., 2]
    color = (S > 0.12) & (V > 0.12)
    if color.sum() > 200:
        s_glob, v_glob = float(S[color].mean()), float(V[color].mean())
        centros = np.array([c for _, c in BANDAS], dtype=np.float32)
        dist = np.abs(((H[..., None] - centros) + 180) % 360 - 180)
        banda = dist.argmin(axis=2)
        for i, (nombre, _) in enumerate(BANDAS):
            m = color & (banda == i)
            if m.sum() < color.sum() * 0.01:
                continue
            tope = 15 if nombre == "Orange" else 35      # la piel se toca poquito
            ds = (float(S[m].mean()) / s_glob - 1) * 50
            dv = (float(V[m].mean()) / v_glob - 1) * 40
            a[f"SaturationAdjustment{nombre}"] = int(round(_limitar(ds, -tope, tope / 2)))
            a[f"LuminanceAdjustment{nombre}"] = int(round(_limitar(dv, -tope, tope)))
    return a


def nombre_limpio(nombre):
    n = re.sub(r'[\\/:*?"<>|\t\r\n]+', " ", nombre).strip()
    n = " ".join(n.split())[:60]
    if not n:
        raise Problema("Falta el nombre del ajuste.")
    return n


def _xml(t):
    return t.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace('"', "&quot;")


def escribir_xmp(ruta, nombre, a):
    simples = "\n".join(f'   crs:{k}="{v}"' for k, v in a.items() if k != "ToneCurvePV2012")
    puntos = "\n".join(f"     <rdf:li>{x}, {y}</rdf:li>" for x, y in a["ToneCurvePV2012"])
    texto = f"""<x:xmpmeta xmlns:x="adobe:ns:meta/" x:xmptk="Adobe XMP Core 7.0-c000 1.000000, 0000/00/00-00:00:00        ">
 <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description rdf:about=""
    xmlns:crs="http://ns.adobe.com/camera-raw-settings/1.0/"
   crs:PresetType="Normal"
   crs:Cluster=""
   crs:UUID="{uuid.uuid4().hex.upper()}"
   crs:SupportsAmount2="True"
   crs:SupportsAmount="True"
   crs:SupportsColor="True"
   crs:SupportsMonochrome="True"
   crs:SupportsHighDynamicRange="True"
   crs:SupportsNormalDynamicRange="True"
   crs:SupportsSceneReferred="True"
   crs:SupportsOutputReferred="True"
   crs:RequiresRGBTables="False"
   crs:ShowInPresets="True"
   crs:ShowInQuickActions="False"
   crs:CameraModelRestriction=""
   crs:Copyright=""
   crs:ContactInfo=""
   crs:Version="15.0"
   crs:ProcessVersion="11.0"
   crs:ToneCurveName2012="Custom"
   crs:ColorGradeBlending="50"
{simples}
   crs:HasSettings="True">
   <crs:Name>
    <rdf:Alt>
     <rdf:li xml:lang="x-default">{_xml(nombre)}</rdf:li>
    </rdf:Alt>
   </crs:Name>
   <crs:Group>
    <rdf:Alt>
     <rdf:li xml:lang="x-default">{GRUPO}</rdf:li>
    </rdf:Alt>
   </crs:Group>
   <crs:ToneCurvePV2012>
    <rdf:Seq>
{puntos}
    </rdf:Seq>
   </crs:ToneCurvePV2012>
  </rdf:Description>
 </rdf:RDF>
</x:xmpmeta>
"""
    os.makedirs(os.path.dirname(ruta), exist_ok=True)
    with open(ruta, "w", encoding="utf-8", newline="\n") as fh:
        fh.write(texto)


def escribir_txt(ruta, a):
    """Los mismos ajustes en un formato facil de leer desde Lua: clave<tab>valor (la curva: x,y,x,y...)."""
    os.makedirs(os.path.dirname(ruta), exist_ok=True)
    with open(ruta, "w", encoding="utf-8", newline="\n") as fh:
        fh.write("ToneCurveName2012\tCustom\n")
        fh.write("ColorGradeBlending\t50\n")
        for k, v in a.items():
            if k == "ToneCurvePV2012":
                v = ",".join(f"{x},{y}" for x, y in v)
            fh.write(f"{k}\t{v}\n")


def main():
    if len(sys.argv) < 5:
        print(__doc__)
        sys.exit(2)
    foto, nombre, carpeta_estilos, carpeta_cr = sys.argv[1:5]
    try:
        nombre = nombre_limpio(nombre)
        a = ajustes(leer_imagen(foto))
        xmp = os.path.join(carpeta_cr, nombre + ".xmp")
        escribir_xmp(xmp, nombre, a)
        escribir_txt(os.path.join(carpeta_estilos, nombre + ".txt"), a)
        print(f"ESTILO\t{nombre}\t{xmp}")
    except Problema as e:
        print(f"ERROR\t{e}")
        sys.exit(3)


if __name__ == "__main__":
    main()
