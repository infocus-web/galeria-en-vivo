"""Encuadre automatico y blanco y negro para fotos repetidas. Lo usa el plugin (Encuadrar.lua y BlancoYNegro.lua).

Uso:
  python encuadre.py recortar <lista.txt> <salida.tsv>
  python encuadre.py byn      <lista.txt> <salida.tsv>
  lista.txt  una foto por linea: "<numero>\t<ruta>\t<orientacion LR (AB, BC, CD, DA)>\t<hora en segundos>\t<bandera>"
             (la bandera es -1 si esta rechazada; la orientacion y la hora pueden venir vacias)

recortar: endereza (lineas horizontales y verticales de la escena) y ajusta el encuadre a las caras
          (regla de tercios, mismo formato que la foto). Salida: numero, CropLeft, CropTop, CropRight,
          CropBottom, CropAngle, motivo. Solo salen las fotos a las que conviene tocar.
byn:      busca fotos casi iguales seguidas (rafagas) y de cada 3 elige una para blanco y negro, nunca
          la mas nitida, para que la mejor quede en color. Salida: numero, grupo, tam_grupo.

Como guarda Lightroom el recorte (medido contra recortes hechos por Aftershoot en un catalogo real):
las 4 esquinas van en el arreglo de pixeles tal como esta guardado (antes de girar por la orientacion),
de 0 a 1; (CropLeft, CropTop) y (CropRight, CropBottom) son las esquinas del rectangulo YA girado, que
gira sobre su centro, en pixeles (no en coordenadas 0..1), y CropAngle positivo = sentido horario.
"""
import os
import sys

AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, AQUI)

try:  # Lightroom lanza Python sin APPDATA: mismo arreglo que predecir.py para ver los paquetes del usuario
    from predecir_entorno import sumar_paquetes_de_usuario
    sumar_paquetes_de_usuario()
except ImportError:
    pass

import math  # noqa: E402

import numpy as np  # noqa: E402
import cv2  # noqa: E402

try:
    import rawpy
except ImportError:
    rawpy = None

EXTS_JPG = (".jpg", ".jpeg")
LADO = 1200  # lado largo de la imagen de trabajo

# orientacion de Lightroom -> giros de 90 grados antihorario para pasar de lo guardado a lo que se ve
GIROS_LR = {"AB": 0, "DA": 1, "CD": 2, "BC": -1}
GIROS_LIBRAW = {0: 0, 3: 2, 5: 1, 6: -1}
GIROS_EXIF = {1: 0, 3: 2, 6: -1, 8: 1}


# ---------------------------------------------------------------- lectura
def _exif_orientacion_jpg(ruta):
    """Orientacion EXIF de un JPG (1, 3, 6, 8) leyendo solo el encabezado."""
    try:
        with open(ruta, "rb") as fh:
            datos = fh.read(128 * 1024)
        i = datos.find(b"Exif\x00\x00")
        if i < 0:
            return 1
        t = datos[i + 6:]
        le = t[:2] == b"II"
        u16 = (lambda b: int.from_bytes(b, "little" if le else "big"))
        ifd = u16(t[4:8])
        n = u16(t[ifd:ifd + 2])
        for k in range(n):
            e = t[ifd + 2 + 12 * k: ifd + 14 + 12 * k]
            if u16(e[0:2]) == 0x0112:
                return u16(e[8:10])
    except Exception:
        pass
    return 1


def leer(ruta, orientacion=""):
    """Devuelve (imagen BGR en la orientacion que se ve, giros, ancho y alto guardados).
    giros = vueltas de 90 grados antihorario de lo guardado a lo que se ve."""
    datos = np.fromfile(ruta, np.uint8) if ruta.lower().endswith(EXTS_JPG) else None
    if datos is not None:
        img = cv2.imdecode(datos, cv2.IMREAD_COLOR | cv2.IMREAD_IGNORE_ORIENTATION)
        if img is None:
            raise ValueError("no se pudo leer")
        Hs, Ws = img.shape[:2]
        giros = GIROS_EXIF.get(_exif_orientacion_jpg(ruta), 0)
    else:
        with rawpy.imread(ruta if ruta.isascii() else open(ruta, "rb")) as r:
            Hs, Ws = r.sizes.height, r.sizes.width
            giros = GIROS_LIBRAW.get(int(r.sizes.flip), 0)
            try:
                th = r.extract_thumb()
                if th.format != rawpy.ThumbFormat.JPEG:
                    raise ValueError
                img = cv2.imdecode(np.frombuffer(th.data, np.uint8), cv2.IMREAD_COLOR | cv2.IMREAD_IGNORE_ORIENTATION)
            except Exception:
                img = cv2.cvtColor(r.postprocess(half_size=True, user_flip=0, output_bps=8), cv2.COLOR_RGB2BGR)
        # algunas camaras (Sony) guardan la vista previa ya girada; si no, esta como el sensor
        if (img.shape[0] > img.shape[1]) != (Hs > Ws) and giros in (1, -1):
            img = np.ascontiguousarray(np.rot90(img, -giros))
    if orientacion in GIROS_LR:
        giros = GIROS_LR[orientacion]
    esc = LADO / max(img.shape[:2])
    if esc < 1:
        img = cv2.resize(img, (round(img.shape[1] * esc), round(img.shape[0] * esc)), interpolation=cv2.INTER_AREA)
    # la imagen chica tiene que tener la proporcion del archivo guardado (los RAW recortan bordes distinto)
    img = cv2.resize(img, (img.shape[1], max(1, round(img.shape[1] * Hs / Ws))), interpolation=cv2.INTER_AREA)
    return np.ascontiguousarray(np.rot90(img, giros)), giros, Ws, Hs


# ---------------------------------------------------------------- caras
_YUNET = None


def caras(img):
    """Caras (x, y, w, h, ojos_y, puntaje) en la imagen que se ve."""
    global _YUNET
    if _YUNET is None:
        modelo = None
        for c in (os.path.join(AQUI, "modelos", "face_detection_yunet_2023mar.onnx"),
                  os.path.join(os.path.expanduser("~"), "modelos", "face_detection_yunet_2023mar.onnx")):
            if os.path.exists(c):
                modelo = c
                break
        _YUNET = cv2.FaceDetectorYN.create(modelo, "", (320, 320), 0.75, 0.3, 50) if modelo else False
    H, W = img.shape[:2]
    salida = []
    if _YUNET:
        _YUNET.setInputSize((W, H))
        _, det = _YUNET.detect(img)
        for d in (det if det is not None else []):
            x, y, w, h = [float(v) for v in d[:4]]
            ojos = (float(d[5]) + float(d[7])) / 2
            salida.append((x, y, w, h, ojos, float(d[14])))
    else:
        cas = cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_frontalface_default.xml")
        gris = cv2.equalizeHist(cv2.cvtColor(img, cv2.COLOR_BGR2GRAY))
        for x, y, w, h in cas.detectMultiScale(gris, 1.1, 6, minSize=(min(H, W) // 40,) * 2):
            salida.append((float(x), float(y), float(w), float(h), y + 0.4 * h, 0.8))
    lado = min(H, W)
    return [c for c in salida if c[3] >= lado * 0.035]


# ---------------------------------------------------------------- enderezar
def inclinacion(img):
    """Grados que esta torcida la escena (horario positivo) segun sus lineas horizontales y verticales,
    o None si no hay lineas suficientes para estar seguro."""
    gris = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    H, W = gris.shape
    diag = math.hypot(W, H)
    lsd = cv2.createLineSegmentDetector(cv2.LSD_REFINE_STD)
    lineas = lsd.detect(cv2.GaussianBlur(gris, (3, 3), 0))[0]
    if lineas is None:
        return None
    angs, pesos = [], []
    for x1, y1, x2, y2 in lineas[:, 0]:
        largo = math.hypot(x2 - x1, y2 - y1)
        if largo < diag * 0.06:
            continue
        a = math.degrees(math.atan2(y2 - y1, x2 - x1))
        a = (a + 90) % 180 - 90  # -90..90
        if abs(a) <= 7:
            t = a  # horizontal
        elif abs(abs(a) - 90) <= 7:
            # vertical: en gran angular las de los costados se abren por perspectiva; pesan solo las del centro
            xm = (x1 + x2) / 2 / W
            if abs(xm - 0.5) > 0.3:
                continue
            t = a - 90 if a > 0 else a + 90
        else:
            continue
        angs.append(t)
        pesos.append(largo)
    if not angs:
        return None
    angs, pesos = np.array(angs), np.array(pesos)
    # el angulo con mas largo de lineas que coinciden (ventana de 0,6 grados)
    mejor, apoyo = 0.0, 0.0
    for c in np.arange(-6, 6.01, 0.05):
        s = pesos[np.abs(angs - c) < 0.3].sum()
        if s > apoyo:
            mejor, apoyo = c, s
    sel = np.abs(angs - mejor) < 0.3
    ang = float(np.average(angs[sel], weights=pesos[sel]))
    # tiene que haber bastante linea que lo diga, y que gane claro sobre "esta derecha"
    derecho = pesos[np.abs(angs) < 0.3].sum()
    if apoyo < diag * 0.6 or (abs(ang) >= 0.3 and derecho > apoyo * 0.6):
        return None
    return ang


# ---------------------------------------------------------------- recorte
def _rot(a):
    c, s = math.cos(a), math.sin(a)
    return np.array([[c, -s], [s, c]])


def _cabe(cx, cy, w, h, ang, W, H):
    """El rectangulo (centro, tamano, girado ang grados horario) queda dentro de la imagen W x H."""
    R = _rot(math.radians(ang))
    for dx, dy in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
        p = np.array([cx, cy]) + R @ np.array([dx * w / 2, dy * h / 2])
        if p[0] < -0.5 or p[1] < -0.5 or p[0] > W + 0.5 or p[1] > H + 0.5:
            return False
    return True


def _mas_grande(cx, cy, prop, ang, W, H):
    """Ancho del rectangulo mas grande de proporcion prop (ancho/alto), centrado en (cx, cy), que entra."""
    lo, hi = 1.0, float(W + H)
    for _ in range(40):
        m = (lo + hi) / 2
        if _cabe(cx, cy, m, m / prop, ang, W, H):
            lo = m
        else:
            hi = m
    return lo


def calcular_recorte(img):
    """(cx, cy, w, h, ang, motivo) en pixeles de la imagen que se ve, o None si no hace falta tocarla."""
    H, W = img.shape[:2]
    prop = W / H
    ang = inclinacion(img)
    if ang is None or abs(ang) < 0.4 or abs(ang) > 5.5:
        ang = 0.0
    motivos = [f"enderezar {ang:+.1f}" if ang else ""]

    # tamano maximo con el giro, centrado
    w_max = _mas_grande(W / 2, H / 2, prop, ang, W, H)
    cx, cy, w = W / 2, H / 2, w_max

    cs = [c for c in caras(img) if c[5] >= 0.75]
    if cs:
        # caja de las personas: cada cara con lugar para hombros y algo de cuerpo
        x0 = min(x - 0.9 * fw for x, y, fw, fh, _, _ in cs)
        x1 = max(x + 1.9 * fw for x, y, fw, fh, _, _ in cs)
        y0 = min(y - 0.6 * fh for x, y, fw, fh, _, _ in cs)
        y1 = max(y + 3.0 * fh for x, y, fw, fh, _, _ in cs)
        x0, x1 = max(0.0, x0), min(float(W), x1)
        y0, y1 = max(0.0, y0), min(float(H), y1)
        ojos = float(np.average([c[4] for c in cs], weights=[c[2] * c[3] for c in cs]))
        sx = (x0 + x1) / 2
        # ajuste suave: como mucho se acerca un 10%, y solo con pocas personas que ocupan poco
        # (en grupos grandes se corta a alguien de los costados)
        if len(cs) <= 3 and (x1 - x0) < W * 0.55:
            w_obj = max((x1 - x0) * 1.2, (y1 - y0) * 1.15 * prop, w_max * 0.90)
        else:
            w_obj = w_max
        w = min(w_max, w_obj)
        # horizontal: centrado en las personas; vertical: ojos en el tercio de arriba
        cx = sx
        cy = ojos + (0.5 - 1 / 3) * (w / prop)
        # que no corte a nadie: el recorte tiene que contener la caja de las personas (con lo que se pueda)
        h = w / prop
        if (x1 - x0) <= w:
            cx = min(max(cx, x1 - w / 2), x0 + w / 2)
        cy = min(cy, y0 + h / 2)  # nunca cortar cabezas: arriba manda
        if (y1 - y0) <= h:
            cy = max(cy, y1 - h / 2)
        # que entre en la foto girada: se corre hacia el centro hasta que entra
        for t in np.linspace(0, 1, 41):
            px, py = cx + (W / 2 - cx) * t, cy + (H / 2 - cy) * t
            if _cabe(px, py, w, w / prop, ang, W, H):
                cx, cy = px, py
                break
        else:
            cx, cy, w = W / 2, H / 2, w_max
        if w < w_max * 0.985 or abs(cx - W / 2) > W * 0.015 or abs(cy - H / 2) > H * 0.015:
            motivos.append(f"encuadre {100 * w / W:.0f}%")

    motivo = " ".join(m for m in motivos if m)
    if not motivo:
        return None
    return cx, cy, w, w / prop, ang, motivo


def a_lightroom(cx, cy, w, h, ang, giros, Wv, Hv):
    """Pasa el recorte de la imagen que se ve (Wv x Hv pixeles) a los valores de Lightroom
    (arreglo guardado, 0..1, esquinas del rectangulo girado)."""
    # punto visto (x, y) normalizado -> guardado normalizado
    def a_guardado(x, y):
        u, v = x / Wv, y / Hv
        if giros == 1:   # se ve girado antihorario
            return 1 - v, u
        if giros == -1:  # horario
            return v, 1 - u
        if giros == 2:
            return 1 - u, 1 - v
        return u, v
    Ws, Hs = (Hv, Wv) if giros in (1, -1) else (Wv, Hv)  # en pixeles de la imagen chica, girada de vuelta
    ux, uy = a_guardado(cx, cy)
    cen = np.array([ux * Ws, uy * Hs])
    ws, hs = (h, w) if giros in (1, -1) else (w, h)
    R = _rot(math.radians(ang))
    ul = cen + R @ np.array([-ws / 2, -hs / 2])
    lr = cen + R @ np.array([ws / 2, hs / 2])
    f = lambda v: min(1.0, max(0.0, float(v)))
    return f(ul[0] / Ws), f(ul[1] / Hs), f(lr[0] / Ws), f(lr[1] / Hs), ang


def recortar_vista(img, cx, cy, w, h, ang):
    """Lo que va a mostrar Lightroom (para las muestras)."""
    a = math.radians(ang)
    R = _rot(a)
    ul0 = np.array([cx - w / 2, cy - h / 2])
    cen = np.array([cx, cy])
    M = np.hstack([R, (cen + R @ (ul0 - cen))[:, None]])
    return cv2.warpAffine(img, M, (int(w), int(h)), flags=cv2.WARP_INVERSE_MAP | cv2.INTER_AREA)


# ---------------------------------------------------------------- blanco y negro
def huella(img):
    """Resumen chico de la foto (colores Lab de una grilla de 16 x 12, borroneada para que un leve
    movimiento de camara o de la gente no cuente) y su nitidez. El brillo se toma relativo a la media
    de la foto: la misma toma con mas o menos exposicion (luz de ventana que cambia) cuenta como igual.
    2026-12-08: antes era 32 x 24 sin normalizar y no juntaba la ronda de manos del cortejo de
    Nathali y Roman (DSC08826-08832, 16 mm, gente moviendose): daba 11 a 22 entre fotos seguidas."""
    chica = cv2.GaussianBlur(img, (0, 0), img.shape[1] / 40)
    chica = cv2.resize(chica, (16, 12) if img.shape[1] >= img.shape[0] else (12, 16), interpolation=cv2.INTER_AREA)
    lab = cv2.cvtColor(chica.astype(np.float32) / 255, cv2.COLOR_BGR2Lab)
    lab[..., 0] -= lab[..., 0].mean()
    lap = cv2.Laplacian(cv2.cvtColor(img, cv2.COLOR_BGR2GRAY), cv2.CV_64F)
    return lab, float(lap.var())


def distancia(a, b):
    """Diferencia media de color entre dos huellas (0 = iguales; hasta ~13 son la misma toma).
    Prueba correr una contra otra hasta 2 celdas (~12% del cuadro): la misma toma con el encuadre un
    poco movido (ej. 002_3743 y 3744 de Eilyn) cuenta como igual."""
    if a.shape != b.shape:
        return 99.0
    h, w = a.shape[:2]
    mejor = 99.0
    for dy in range(-CORRIMIENTO, CORRIMIENTO + 1):
        for dx in range(-CORRIMIENTO, CORRIMIENTO + 1):
            A = a[max(0, dy):h + min(0, dy), max(0, dx):w + min(0, dx)]
            B = b[max(0, -dy):h + min(0, -dy), max(0, -dx):w + min(0, -dx)]
            mejor = min(mejor, float(np.sqrt(((A - B) ** 2).sum(-1)).mean()))
    return mejor


CORRIMIENTO = 2


def grupos_byn(items, umbral=13.0, max_seg=30.0):
    """items: lista de (numero, hora, huella, nitidez) en orden de toma. Devuelve [(numero, grupo, tam)]."""
    grupos, actual = [], []
    for it in items:
        if actual:
            prev = actual[-1]
            cerca = it[1] is None or prev[1] is None or abs(it[1] - prev[1]) <= max_seg
            if cerca and distancia(it[2], prev[2]) <= umbral and distancia(it[2], actual[0][2]) <= umbral * 1.35:
                actual.append(it)
                continue
            grupos.append(actual)
        actual = [it]
    if actual:
        grupos.append(actual)
    salida, g = [], 0
    for grupo in grupos:
        n = len(grupo)
        if n < 3:
            continue
        g += 1
        # una de cada 3, repartidas en la rafaga, nunca la mas nitida
        mejor = max(grupo, key=lambda x: x[3])[0]
        cuantas = n // 3
        for k in range(cuantas):
            tramo = grupo[k * 3:(k + 1) * 3] if k < cuantas - 1 else grupo[k * 3:]
            opciones = [x for x in tramo if x[0] != mejor] or tramo
            # la del medio del tramo (la que menos cambia la historia)
            elegida = opciones[len(opciones) // 2]
            salida.append((elegida[0], g, n))
    return salida


# ---------------------------------------------------------------- lista y salida
def leer_lista(ruta):
    filas = []
    with open(ruta, encoding="utf-8-sig") as fh:
        for linea in fh:
            p = linea.rstrip("\r\n").split("\t")
            if len(p) < 2:
                continue
            p += [""] * (5 - len(p))
            hora = float(p[3]) if p[3] else None
            filas.append((p[0], p[1], p[2], hora, p[4]))
    return filas


def _trabajo_recorte(fila):
    numero, ruta, ori = fila[0], fila[1], fila[2]
    try:
        img, giros, _, _ = leer(ruta, ori)
        r = calcular_recorte(img)
        if r is None:
            return numero, None
        cx, cy, w, h, ang, motivo = r
        Hv, Wv = img.shape[:2]
        return numero, (*a_lightroom(cx, cy, w, h, ang, giros, Wv, Hv), motivo)
    except Exception as e:  # una foto rara no frena las demas
        return numero, ("error", str(e))


def _trabajo_huella(fila):
    numero, ruta, ori = fila[0], fila[1], fila[2]
    try:
        img, _, _, _ = leer(ruta, ori)
        h, nit = huella(img)
        return numero, h, nit
    except Exception:
        return numero, None, 0.0


def _mapa(func, filas):
    from multiprocessing import Pool
    procesos = max(1, min(8, (os.cpu_count() or 2) - 1))
    if len(filas) < 8:
        return [func(f) for f in filas]
    with Pool(procesos) as pool:
        return pool.map(func, filas, chunksize=4)


def main():
    if len(sys.argv) != 4 or sys.argv[1] not in ("recortar", "byn"):
        print(__doc__)
        sys.exit(2)
    modo, lista, salida = sys.argv[1:]
    filas = leer_lista(lista)
    tmp = salida + ".tmp"
    if modo == "recortar":
        res = _mapa(_trabajo_recorte, filas)
        with open(tmp, "w", encoding="utf-8", newline="\n") as fh:
            fh.write("numero\tCropLeft\tCropTop\tCropRight\tCropBottom\tCropAngle\tmotivo\n")
            n = 0
            for numero, r in res:
                if r is None or r[0] == "error":
                    continue
                L, T, R_, B, ang, motivo = r
                fh.write(f"{numero}\t{L:.6f}\t{T:.6f}\t{R_:.6f}\t{B:.6f}\t{ang:.2f}\t{motivo}\n")
                n += 1
        os.replace(tmp, salida)
        print(f"{n} de {len(filas)} fotos con recorte")
    else:
        candidatas = [f for f in filas if f[4] != "-1"]
        candidatas.sort(key=lambda f: (f[3] is None, f[3] or 0, f[1]))
        hs = {n: (h, nit) for n, h, nit in _mapa(_trabajo_huella, candidatas)}
        items = [(f[0], f[3], hs[f[0]][0], hs[f[0]][1]) for f in candidatas if hs.get(f[0], (None,))[0] is not None]
        elegidas = grupos_byn(items)
        with open(tmp, "w", encoding="utf-8", newline="\n") as fh:
            fh.write("numero\tgrupo\ttam_grupo\n")
            for numero, g, n in elegidas:
                fh.write(f"{numero}\t{g}\t{n}\n")
        os.replace(tmp, salida)
        print(f"{len(elegidas)} fotos para blanco y negro en {len({g for _, g, _ in elegidas})} rafagas")


if __name__ == "__main__":
    main()
