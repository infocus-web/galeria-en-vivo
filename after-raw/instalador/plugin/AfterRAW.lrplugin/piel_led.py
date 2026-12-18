"""Balance LED (Pablo 2026-12-18: "el mayor problema es el balance de blancos con la luz LED").

Mide la piel de cada JPG chico que exporta BalanceLed.lua (ya revelado, con el balance que tiene la foto) y
devuelve el color de la piel en Lab: a* (rojo/magenta, + / verde, -) y b* (amarillo, + / azul, -).
BalanceLed.lua compara con el objetivo de Pablo (a* 13.5, b* 11: mediana de ~10.200 caras que el edito en
2023-2025, ver piel_balance.py) y corrige Temperatura y Matiz de la foto entera. Se mide de nuevo despues de
escribir, para que la segunda vuelta corrija lo que falto con la respuesta real de esa foto (con luz LED la
piel no responde al balance como con luz de dia).

Lista: "numero<tab>jpg". Salida: "numero<tab>a<tab>b<tab>L<tab>caras" (a y b = '-' si no hay cara usable).
La piel es la mediana ponderada por tamanio de todas las caras usables (no solo la mas grande): en una foto de
grupo con luces de colores una sola cara puede estar en una franja de otro color.
"""
import os
import sys

import cv2
import numpy as np

MODELO = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'modelos', 'face_detection_yunet_2023mar.onnx')
CARA_MIN = 40  # px en la imagen de 1000
L_RANGO = (30, 90)


def medir(ruta, detector):
    img = cv2.imdecode(np.fromfile(ruta, np.uint8), cv2.IMREAD_COLOR)
    if img is None:
        return None
    h, w = img.shape[:2]
    f = 1000 / max(h, w)
    if f != 1:
        img = cv2.resize(img, (int(w * f), int(h * f)), interpolation=cv2.INTER_AREA)
        h, w = img.shape[:2]
    detector.setInputSize((w, h))
    _, caras = detector.detect(img)
    if caras is None:
        return None
    lab = cv2.cvtColor(img, cv2.COLOR_BGR2LAB).astype(np.float32)
    datos = []
    for c in caras:
        x, y, cw, ch = c[:4]
        if cw < CARA_MIN:
            continue
        # franja central de la cara (mejillas y nariz), igual que piel_balance.py
        r = lab[max(int(y + ch * .35), 0):int(y + ch * .65), max(int(x + cw * .25), 0):int(x + cw * .75)].reshape(-1, 3)
        if len(r) == 0:
            continue
        L = r[:, 0] * 100 / 255
        r = r[(L > L_RANGO[0]) & (L < L_RANGO[1])]
        if len(r) < 100:
            continue
        datos.append((float(cw), float(np.median(r[:, 1]) - 128), float(np.median(r[:, 2]) - 128),
                      float(np.median(r[:, 0]) * 100 / 255)))
    if not datos:
        return None
    d = np.array(datos)
    peso = d[:, 0] / d[:, 0].sum()
    return float((d[:, 1] * peso).sum()), float((d[:, 2] * peso).sum()), float((d[:, 3] * peso).sum()), len(datos)


def main():
    lista, salida = sys.argv[1], sys.argv[2]
    detector = cv2.FaceDetectorYN.create(MODELO, '', (320, 320), 0.7)
    tmp = salida + '.tmp'
    n_ok = 0
    with open(lista, encoding='utf-8-sig') as fh, open(tmp, 'w', encoding='utf-8', newline='\n') as out:
        out.write('numero\ta\tb\tL\tcaras\n')
        for linea in fh:
            partes = linea.rstrip('\r\n').split('\t')
            if len(partes) < 2:
                continue
            try:
                m = medir(partes[1], detector)
            except Exception:
                m = None
            if m is None:
                out.write(f'{partes[0]}\t-\t-\t-\t0\n')
            else:
                n_ok += 1
                out.write(f'{partes[0]}\t{m[0]:.1f}\t{m[1]:.1f}\t{m[2]:.1f}\t{m[3]}\n')
    os.replace(tmp, salida)
    print(f'piel medida en {n_ok} fotos')


if __name__ == '__main__':
    main()
