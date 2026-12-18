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
PESO_FOTO = 0.7
MAX_MIRED_FOTO = 30
# Piel azul (Pablo 2026-12-17, Corporativo Pilar: "ME PONE TODAS LAS FOTOS AZULES"). Con pantallas LED azules el
# balance automatico de Lightroom bajo de ~4800 K a ~3300 K y la piel quedo con b* entre -10 y -40 (objetivo 11).
# Los topes de arriba (30 mired por foto) mas la Intensidad dejaban corregir apenas un cuarto, y el plugin descartaba
# todo cambio de mas de 1500 K (JPH02265: camara 8200, automatico 3410). Si la piel esta mas azul que PIEL_AZUL, el
# tope pasa a MAX_MIRED_AZUL y el plugin aplica al menos 3/4 de la correccion. Entera (piel a b* 11) ponia amarillas
# las pantallas LED: asi la gente vuelve a tener color y el fondo azul sigue azul.
PIEL_AZUL = 1.0
MAX_MIRED_AZUL = 60
LIMITES_K = (2500, 9000)
# Piel quemada (Pablo 2026-12-11, acto del jardin: caras a L* 84-95 con la exposicion del modelo mas los blancos
# del ajuste; la que aprobo tenia la piel a L* 72). Si la mediana de la piel de una escena pasa L_MAX, se baja la
# exposicion de toda la escena lo que haga falta para llevarla a L_OBJETIVO (por luminancia: 1 EV = el doble de Y),
# nunca mas de BAJA_MAX EV. Nunca se sube.
# 2026-12-13 (Pablo, abanderada de Entrega Diplomas: "la exposicion de los rostros es muy alta"): mas bajo
# Calibrado con la abanderada (19:15:24) que Pablo corrigio a mano: en pantalla la piel paso de L* 88 (After RAW)
# a 72 (la de el) = -0.74 EV. La exportacion que se mide aca da 82 para la de After RAW, asi que el objetivo es 67.
# 2026-12-13, segunda referencia (JPH08893): con 67 After RAW bajo -0,97 EV y Pablo a mano -0,94, piel 72 en las dos.
# Lo que faltaba era contraste (+18 de Pablo), que ahora suma TodoNucleo junto con la bajada.
L_OBJETIVO = 67.0
L_MAX = 70.0
BAJA_MAX = 1.2
CARA_MIN_LUZ = 20  # px (en la imagen de 1000): las caras chicas de las fotos de grupo tambien cuentan para la luz
MODELO = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'modelos', 'face_detection_yunet_2023mar.onnx')


def _y(l):
    """Luminancia relativa (0-1) de un L* de Lab."""
    f = (l + 16) / 116
    return f ** 3 if f > 6 / 29 else (l / 903.3)


def ev_para_bajar(l):
    """EV (negativo o 0) que lleva una piel de L* l a L_OBJETIVO."""
    if l <= L_MAX:
        return 0.0
    return max(-BAJA_MAX, float(np.log2(_y(L_OBJETIVO) / _y(min(l, 99.0)))))


def piel(ruta, detector):
    """(b*, L*) del centro de la cara mas grande: b* (amarillo) o None si no hay una cara usable para el color,
    L* (claridad, sin descartar lo quemado) o None si no hay ninguna cara."""
    datos = np.fromfile(ruta, np.uint8)
    img = cv2.imdecode(datos, cv2.IMREAD_COLOR)
    if img is None:
        return None, None
    h, w = img.shape[:2]
    f = 1000 / max(h, w)
    if f != 1:
        img = cv2.resize(img, (int(w * f), int(h * f)), interpolation=cv2.INTER_AREA)
        h, w = img.shape[:2]
    detector.setInputSize((w, h))
    _, caras = detector.detect(img)
    if caras is None:
        return None, None
    lab = cv2.cvtColor(img, cv2.COLOR_BGR2LAB).astype(np.float32)
    mejor, luz = None, None
    for c in caras:
        x, y, cw, ch = c[:4]
        if cw < CARA_MIN_LUZ:
            continue
        # franja central de la cara (mejillas y nariz, sin ojos ni boca), igual que en la medicion del objetivo
        x0, x1 = int(x + cw * .25), int(x + cw * .75)
        y0, y1 = int(y + ch * .35), int(y + ch * .65)
        r = lab[max(y0, 0):y1, max(x0, 0):x1].reshape(-1, 3)
        if len(r) == 0:
            continue
        L = r[:, 0] * 100 / 255
        if luz is None or cw > luz[0]:
            luz = (cw, float(np.median(L)))
        if cw < 40:
            continue
        r = r[(L > 30) & (L < 90)]
        if len(r) < 100:
            continue
        if mejor is None or cw > mejor[0]:
            mejor = (cw, float(np.median(r[:, 2]) - 128))
    return (mejor[1] if mejor else None), (luz[1] if luz else None)


def main():
    lista, salida = sys.argv[1], sys.argv[2]
    filas = []
    with open(lista, encoding='utf-8-sig') as fh:
        for linea in fh:
            partes = linea.rstrip('\r\n').split('\t')
            if len(partes) >= 4:
                filas.append((partes[0], partes[1], partes[2], float(partes[3])))
    detector = cv2.FaceDetectorYN.create(MODELO, '', (320, 320), 0.7)
    por_escena = {}  # escena -> [mired objetivo de cada cara]
    luz_escena = {}  # escena -> [L* de la piel de cada foto]
    luz_foto = {}  # n -> L* de la piel de esa foto
    mired_actual = {}  # escena -> [mired con el que se exporto]
    fotos_escena = {}
    obj_foto = {}  # n -> mired objetivo por la cara de esa foto
    b_foto = {}  # n -> b* de la piel de esa foto
    for n, jpg, escena, temp in filas:
        fotos_escena[escena] = fotos_escena.get(escena, 0) + 1
        mired = 1e6 / temp
        mired_actual.setdefault(escena, []).append(mired)
        try:
            b, l = piel(jpg, detector)
        except Exception:
            b, l = None, None
        if l is not None:
            luz_escena.setdefault(escena, []).append(l)
            luz_foto[n] = l
        if b is not None:
            b_foto[n] = b
            obj = mired + (OBJETIVO_B - b) / B_POR_MIRED
            por_escena.setdefault(escena, []).append(obj)
            obj_foto[n] = (obj, mired)
    todas = [m for v in por_escena.values() for m in v]
    tmp = salida + '.tmp'
    with open(tmp, 'w', encoding='utf-8', newline='\n') as fh:
        fh.write('numero\tTemperature\tcaras\tExposicion\tluz\tpropia\tazul\n')
        evento = st.median(todas) if todas else None
        for n, _, escena, temp in filas:
            luces = luz_escena.get(escena, [])
            # con pocas caras la bajada se achica en proporcion (una sola cara rara no oscurece la escena)
            # (2026-12-13: si en la escena se midieron todas las fotos, va entera aunque sean menos de MIN_CARAS:
            # con una sola foto se bajaba un tercio y no se notaba)
            ev = (ev_para_bajar(st.median(luces)) * min(len(luces), MIN_CARAS) / min(fotos_escena[escena], MIN_CARAS)
                  if luces else 0.0)
            # 2026-12-13 (Pablo: "no corrige los rostros quemados en todas las fotos"): la luz cambia de foto a foto
            # en un escenario; si la foto tiene su propia cara medida, va con la suya y no con la mediana de la escena
            if n in luz_foto:
                ev = ev_para_bajar(luz_foto[n])
                luz = f'{luz_foto[n]:.0f}'
            luz = f'{st.median(luces):.0f}' if luces else '-'
            if evento is None:
                fh.write(f'{n}\t-\t0\t{ev:.2f}\t{luz}\t0\t0\n')
                continue
            if True:
                caras = por_escena.get(escena, [])
                m = st.median(caras) if caras else evento
                peso = min(len(caras), MIN_CARAS) / MIN_CARAS
                m = peso * m + (1 - peso) * evento
                base = st.median(mired_actual[escena])
                bs = [b_foto[x] for x, _, e, _ in filas if e == escena and x in b_foto]
                azul = 1 if bs and st.median(bs) < PIEL_AZUL else 0
                tope = MAX_MIRED_AZUL if azul else MAX_MIRED
                m = max(base - tope, min(base + tope, m))
                propia = 0
                # 2026-12-16 (Pablo, Book Gianella JPH01572: 1000 K mas calida que su edicion): una escena por
                # horario junta lugares distintos (sol, sombra de arboles) y la mediana no corregia la foto. Si la
                # foto tiene su cara medida, va su propio objetivo (PESO_FOTO) mezclado con el de la escena, con
                # tope desde la temperatura de la foto, y el plugin lo aplica desde la foto y no desde la escena.
                if n in obj_foto:
                    obj, mired = obj_foto[n]
                    azul = 1 if b_foto[n] < PIEL_AZUL else 0
                    m = PESO_FOTO * obj + (1 - PESO_FOTO) * m
                    tope = MAX_MIRED_AZUL if azul else MAX_MIRED_FOTO
                    m = max(mired - tope, min(mired + tope, m))
                    propia = 1
                k = max(LIMITES_K[0], min(LIMITES_K[1], 1e6 / m))
                fh.write(f'{n}\t{int(round(k / 10) * 10)}\t{len(caras)}\t{ev:.2f}\t{luz}\t{propia}\t{azul}\n')
    os.replace(tmp, salida)
    print(f'{len(todas)} caras en {len(por_escena)} de {len(mired_actual)} escenas; '
          f'piel por escena: {{{", ".join(f"{e}: {st.median(v):.0f}" for e, v in luz_escena.items())}}}')


if __name__ == '__main__':
    main()
