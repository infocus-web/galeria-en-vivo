"""Balance de blancos por la piel (segunda pasada de "Todo en un clic", Pablo 2026-12-10).

Lee una lista "numero<tab>jpg<tab>escena<tab>temperatura": JPG chicos que el plugin exporto DESPUES de aplicar el
revelado y el Ajuste final, la escena de cada foto (cortes por hora) y la temperatura (Kelvin) que tenia al exportar.
Mide la piel de la cara mas grande de cada foto y calcula, por escena, la temperatura que deja la piel en el
objetivo de Pablo. Escribe "numero<tab>Temperature<tab>caras" (la temperatura de la escena de esa foto).

De donde salen los numeros (medidos con este mismo codigo, scratchpad de la sesion 2026-12-10):
- OBJETIVO_B: amarillo de la piel (b* de Lab, OpenCV 8 bits menos 128) en ~10.200 caras de 323 eventos que Pablo
  edito en 2023-2025: mediana 11, +-2.5 entre eventos. (El magenta, a* ~13.5, no se corrige: mover tinte y
  temperatura a la vez salio inestable.)
- B_POR_MIRED: cuanto cambia ese b* por cada mired (1e6/K) en Lightroom con su ajuste, medido en Cintia y Alex
  (19 fotos de dia, mismas fotos a 4650 y 5050 K). Mas mired = mas frio = menos amarillo.
- Escenas con menos de MIN_CARAS caras se mezclan con el valor del evento entero; el cambio se limita a
  MAX_MIRED para que una cara rara no mande la escena a cualquier lado.
"""
import os
import statistics as st
import sys

import cv2
import numpy as np

OBJETIVO_B = 11.0
B_POR_MIRED = -0.528
MIN_CARAS = 3
MAX_MIRED = 60
LIMITES_K = (2500, 9000)
MODELO = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'modelos', 'face_detection_yunet_2023mar.onnx')


def piel_b(ruta, detector):
    """b* (amarillo) del centro de la cara mas grande, o None si no hay una cara usable."""
    datos = np.fromfile(ruta, np.uint8)
    img = cv2.imdecode(datos, cv2.IMREAD_COLOR)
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
    mejor = None
    for c in caras:
        x, y, cw, ch = c[:4]
        if cw < 40:
            continue
        # franja central de la cara (mejillas y nariz, sin ojos ni boca), igual que en la medicion del objetivo
        x0, x1 = int(x + cw * .25), int(x + cw * .75)
        y0, y1 = int(y + ch * .35), int(y + ch * .65)
        r = lab[max(y0, 0):y1, max(x0, 0):x1].reshape(-1, 3)
        L = r[:, 0] * 100 / 255
        r = r[(L > 30) & (L < 90)]
        if len(r) < 100:
            continue
        if mejor is None or cw > mejor[0]:
            mejor = (cw, float(np.median(r[:, 2]) - 128))
    return mejor[1] if mejor else None


def main():
    lista, salida = sys.argv[1], sys.argv[2]
    filas = []
    with open(lista, encoding='utf-8-sig') as fh:
        for linea in fh:
            partes = linea.rstrip('\r\n').split('\t')
            if len(partes) >= 4:
                filas.append((partes[0], partes[1], partes[2], float(partes[3])))
    detector = cv2.FaceDetectorYN.create(MODELO, '', (320, 320), 0.8)
    por_escena = {}  # escena -> [mired objetivo de cada cara]
    mired_actual = {}  # escena -> [mired con el que se exporto]
    for n, jpg, escena, temp in filas:
        mired = 1e6 / temp
        mired_actual.setdefault(escena, []).append(mired)
        try:
            b = piel_b(jpg, detector)
        except Exception:
            b = None
        if b is not None:
            por_escena.setdefault(escena, []).append(mired + (OBJETIVO_B - b) / B_POR_MIRED)
    todas = [m for v in por_escena.values() for m in v]
    tmp = salida + '.tmp'
    with open(tmp, 'w', encoding='utf-8', newline='\n') as fh:
        fh.write('numero\tTemperature\tcaras\n')
        if todas:
            evento = st.median(todas)
            for n, _, escena, _ in filas:
                caras = por_escena.get(escena, [])
                m = st.median(caras) if caras else evento
                peso = min(len(caras), MIN_CARAS) / MIN_CARAS
                m = peso * m + (1 - peso) * evento
                base = st.median(mired_actual[escena])
                m = max(base - MAX_MIRED, min(base + MAX_MIRED, m))
                k = max(LIMITES_K[0], min(LIMITES_K[1], 1e6 / m))
                fh.write(f'{n}\t{int(round(k / 10) * 10)}\t{len(caras)}\n')
    os.replace(tmp, salida)
    print(f'{len(todas)} caras en {len(por_escena)} de {len(mired_actual)} escenas')


if __name__ == '__main__':
    main()
