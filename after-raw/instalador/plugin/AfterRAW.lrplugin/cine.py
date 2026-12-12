"""Estilo cine: mide cuanta luz de color (LED) hay en las sombras de cada foto, para bajar el teal ahi.

Uso:
  python cine.py medir <lista.txt> <salida.tsv>
      lista: numero<tab>ruta<tab>orientacion (el mismo formato que encuadre.py)
      salida: numero<tab>sombras_sat<tab>croma_sombras
  python cine.py muestras <carpeta_salida> <foto1.jpg> [foto2.jpg ...]
      arma un antes/despues aproximado (simulado sobre el JPG, no es el render de Lightroom)

Los valores del estilo viven aca y en EstiloCine.lua (ESTILO); si se cambian, cambiar los dos.
"""
import os
import sys

import numpy as np
import cv2

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from encuadre import leer, leer_lista, _mapa  # noqa: E402

# medido en los 42 pares de referencia
ESTILO = {
    "sombras_tono": 195, "sombras_sat": 12,   # teal suave
    "altas_tono": 45, "altas_sat": 6,         # apenas calido
    "verde_sat": -25, "azul_sat": 10, "naranja_lum": 5,
    "blancos": 8,
}
# croma (Lab) de las sombras: hasta CROMA_OK son sombras normales; desde CROMA_LED, luz de color fuerte
CROMA_OK, CROMA_LED, MINIMO = 18.0, 40.0, 0.25


def croma_sombras(img_bgr):
    """Percentil 75 del croma de los pixeles oscuros (L* 3..35). 0 si casi no hay sombras."""
    lab = cv2.cvtColor(img_bgr, cv2.COLOR_BGR2LAB).astype(np.float32)
    L = lab[..., 0] * (100 / 255)
    a, b = lab[..., 1] - 128, lab[..., 2] - 128
    m = (L > 3) & (L < 35)
    if m.mean() < 0.03:
        return 0.0
    return float(np.percentile(np.hypot(a[m], b[m]), 75))


def sat_sombras(croma):
    """Saturacion del teal de sombras para esta foto: la base, menos cuanto mas LED haya."""
    f = 1 - (croma - CROMA_OK) / (CROMA_LED - CROMA_OK)
    return int(round(ESTILO["sombras_sat"] * float(np.clip(f, MINIMO, 1))))


def _trabajo(fila):
    numero, ruta, ori = fila[0], fila[1], fila[2]
    try:
        img, _, _, _ = leer(ruta, ori)
        c = croma_sombras(img)
        return numero, sat_sombras(c), c
    except Exception:  # una foto rara no frena las demas: va con el valor de siempre
        return numero, ESTILO["sombras_sat"], -1.0


# ---------------------------------------------------------------- simulacion para las muestras
def _banda(h, centro, ancho):
    d = np.abs((h - centro + 180) % 360 - 180)
    return np.clip(1 - d / ancho, 0, 1)


def _tinte(tono):
    hsv = np.uint8([[[tono / 2, 255, 255]]])
    return cv2.cvtColor(hsv, cv2.COLOR_HSV2RGB)[0, 0].astype(np.float32) / 255


def simular(img_bgr, sombras_sat):
    """Aproximacion del estilo sobre un JPG ya revelado (solo para mirar)."""
    rgb = cv2.cvtColor(img_bgr, cv2.COLOR_BGR2RGB).astype(np.float32) / 255
    Y = rgb @ np.float32([0.2126, 0.7152, 0.0722])
    # blancos: levanta la parte alta
    t = np.clip((Y - 0.55) / 0.45, 0, 1)
    rgb = rgb * (1 + 0.006 * ESTILO["blancos"] * (t * t * (3 - 2 * t)))[..., None]
    # HSL
    hsv = cv2.cvtColor(np.clip(rgb, 0, 1), cv2.COLOR_RGB2HSV)
    H, S, V = hsv[..., 0], hsv[..., 1], hsv[..., 2]
    S *= 1 + ESTILO["verde_sat"] / 100 * _banda(H, 115, 50)
    S *= 1 + ESTILO["azul_sat"] / 100 * _banda(H, 225, 40)
    V *= 1 + ESTILO["naranja_lum"] / 100 * 0.8 * _banda(H, 28, 25) * np.clip(S * 3, 0, 1)
    rgb = cv2.cvtColor(np.dstack([H, np.clip(S, 0, 1), V]), cv2.COLOR_HSV2RGB)
    # color de sombras y altas luces
    Y = rgb @ np.float32([0.2126, 0.7152, 0.0722])
    ws = np.clip(1 - Y / 0.6, 0, 1) ** 1.5 * np.clip(Y / 0.05, 0, 1)
    wa = np.clip((Y - 0.5) / 0.5, 0, 1) ** 1.5
    for tono, sat, w in ((ESTILO["sombras_tono"], sombras_sat, ws), (ESTILO["altas_tono"], ESTILO["altas_sat"], wa)):
        c = _tinte(tono)
        rgb = rgb + (sat / 100) * 0.35 * w[..., None] * (c - c.mean())
    return cv2.cvtColor((np.clip(rgb, 0, 1) * 255 + 0.5).astype(np.uint8), cv2.COLOR_RGB2BGR)


def muestras(carpeta, fotos):
    os.makedirs(carpeta, exist_ok=True)
    for ruta in fotos:
        img, _, _, _ = leer(ruta)
        c = croma_sombras(img)
        s = sat_sombras(c)
        despues = simular(img, s)
        sin_freno = simular(img, ESTILO["sombras_sat"])
        h = img.shape[0]
        sep = np.full((h, 12, 3), 255, np.uint8)
        par = [img, sep, despues]
        if s != ESTILO["sombras_sat"]:
            par += [sep, sin_freno]
        out = np.hstack(par)
        nombre = os.path.splitext(os.path.basename(ruta))[0]
        cv2.imencode(".jpg", out, [cv2.IMWRITE_JPEG_QUALITY, 88])[1].tofile(os.path.join(carpeta, nombre + "_cine.jpg"))
        print(f"{nombre}\tcroma_sombras={c:.1f}\tsombras_sat={s}")


def main():
    if len(sys.argv) >= 4 and sys.argv[1] == "muestras":
        muestras(sys.argv[2], sys.argv[3:])
        return
    if len(sys.argv) != 4 or sys.argv[1] != "medir":
        print(__doc__)
        sys.exit(2)
    _, _, lista, salida = sys.argv
    res = _mapa(_trabajo, leer_lista(lista))
    tmp = salida + ".tmp"
    with open(tmp, "w", encoding="utf-8", newline="\n") as fh:
        fh.write("numero\tsombras_sat\tcroma_sombras\n")
        for numero, s, c in res:
            fh.write(f"{numero}\t{s}\t{c:.1f}\n")
    os.replace(tmp, salida)
    print(f"{len(res)} fotos medidas")


if __name__ == "__main__":
    main()
