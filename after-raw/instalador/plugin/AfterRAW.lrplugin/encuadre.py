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
        try:
            if rawpy is None:
                raise ValueError("falta rawpy para leer RAW")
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
        except Exception as e:
            # camara que este LibRaw no abre (Nikon Z5II, NEF HE/HE*...): la vista previa JPEG (ver lectura.py)
            import lectura
            try:
                img, giros, _ = lectura.imagen_previa(ruta)
            except Exception:
                raise e
            Hs, Ws = img.shape[:2]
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


# ---------------------------------------------------------------- pose (que no corte pies, manos ni cabeza)
# 2026-12-10: Pablo mostro recortes que dejaban las sandalias afuera y manos cortadas en el borde.
# MediaPipe Pose (modelos/pose_landmarker_full.task, Apache 2.0, viene en el instalador; mediapipe ya
# esta en el Python del plugin) marca 33 puntos por persona. Regla: todo punto clave visible de las
# personas importantes (cabeza, codos, manos, rodillas, pies) queda adentro del recorte, con aire.
# Si no entra ni abriendo ni enderezando menos, la foto queda sin recortar.
_POSE = None
CABEZA = tuple(range(0, 11))
CODOS, MANOS = (13, 14), (15, 16, 17, 18, 19, 20, 21, 22)
RODILLAS, PIES = (25, 26), (27, 28, 29, 30, 31, 32)


def _detector_pose():
    global _POSE
    if _POSE is None:
        _POSE = False
        modelo = os.path.join(AQUI, "modelos", "pose_landmarker_full.task")
        if os.path.exists(modelo):
            try:
                os.environ.setdefault("GLOG_minloglevel", "2")
                os.environ.setdefault("TF_CPP_MIN_LOG_LEVEL", "3")
                import mediapipe as mp
                from mediapipe.tasks.python import BaseOptions, vision
                op = vision.PoseLandmarkerOptions(
                    base_options=BaseOptions(model_asset_path=modelo),
                    running_mode=vision.RunningMode.IMAGE, num_poses=8,
                    min_pose_detection_confidence=0.4, min_pose_presence_confidence=0.4,
                    output_segmentation_masks=True)
                _POSE = (mp, vision.PoseLandmarker.create_from_options(op))
            except Exception:
                _POSE = False
    return _POSE


class _Poses(list):
    """Lista de poses que ademas guarda, por persona, la silueta: (x0, x1, y de abajo) en pixeles o None."""
    siluetas = ()


def poses(img):
    """Lista de personas; cada una es una lista de 33 (x, y, visibilidad) en pixeles de la imagen que se ve.
    .siluetas: borde de abajo de cada persona segun la mascara (incluye vestido y ruedo, que los pies no marcan)."""
    det = _detector_pose()
    if not det:
        return []
    mp, lm = det
    H, W = img.shape[:2]
    try:
        r = lm.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(img, cv2.COLOR_BGR2RGB)))
    except Exception:
        return []
    out = _Poses([[(q.x * W, q.y * H, q.visibility) for q in p] for p in r.pose_landmarks])
    sil = []
    for m in (getattr(r, "segmentation_masks", None) or []):
        try:
            a = m.numpy_view()
            a = a[..., 0] if a.ndim == 3 else a
            if a.shape[:2] != (H, W):
                a = cv2.resize(a, (W, H))
            ys, xs = np.nonzero(a > 0.5)
            sil.append((float(xs.min()), float(xs.max()), float(ys.max())) if len(ys) > 50 else None)
        except Exception:
            sil.append(None)
    out.siluetas = sil if len(sil) == len(out) else [None] * len(out)
    return out


def puntos_clave(img, cs, ps=None, pies=None):
    """Cajas (x0, y0, x1, y1) que el recorte no puede cortar: cabeza, codos, manos, rodillas y pies de las
    personas importantes (las que tienen una cara detectada, o grandes si no hay caras).
    pies: si es una lista, le agrega (y del pie mas bajo, escala) de cada persona de cuerpo entero."""
    H, W = img.shape[:2]
    ps = poses(img) if ps is None else ps
    cajas = []
    siluetas = list(getattr(ps, "siluetas", ())) or [None] * len(ps)
    for p, sil in zip(ps, siluetas):
        hx, hy = p[11][0] - p[12][0], p[11][1] - p[12][1]
        s = math.hypot(hx, hy)  # ancho de hombros: la escala de la persona
        cara = [(x, y) for x, y, v in (p[i] for i in CABEZA) if v > 0.5]
        if cs and cara:
            mx, my = np.mean(cara, axis=0)
            if not any(fx - 0.5 * fw <= mx <= fx + 1.5 * fw and fy - 0.5 * fh <= my <= fy + 1.5 * fh
                       for fx, fy, fw, fh, _, _ in cs):
                continue
            fw_cara = max(fw for fx, fy, fw, fh, _, _ in cs
                          if fx - 0.5 * fw <= mx <= fx + 1.5 * fw and fy - 0.5 * fh <= my <= fy + 1.5 * fh)
            s = max(s, 1.6 * fw_cara)
        elif cs or s < 0.06 * min(W, H):
            continue
        s = max(s, 0.04 * min(W, H))

        def caja(idx, izq, der, arr, aba):
            for i in idx:
                x, y, v = p[i]
                if v < 0.5 or not (0 <= x <= W and 0 <= y <= H):
                    continue  # no se ve, o ya lo dejo afuera la toma: no hay nada que cuidar
                cajas.append((max(0.0, x - izq * s), max(0.0, y - arr * s),
                              min(float(W), x + der * s), min(float(H), y + aba * s)))
        caja(CABEZA, 0.35, 0.35, 0.75, 0.2)   # arriba de los ojos queda la frente y el pelo
        caja(CODOS, 0.15, 0.15, 0.15, 0.15)
        caja(MANOS, 0.25, 0.25, 0.25, 0.25)
        caja(RODILLAS, 0.15, 0.15, 0.15, 0.15)
        caja(PIES, 0.25, 0.25, 0.15, 0.3)     # aire abajo de los pies
        # un pie se cuida entero (tobillo, talon y punta): si una parte se ve bien, las otras tambien cuentan
        # aunque el modelo las marque con poca seguridad (Pablo, DSC08450 de Guada: la punta de la bota
        # de la pierna cruzada salio con 0,49 y el recorte la dejo afuera)
        for lado in ((27, 29, 31), (28, 30, 32)):
            if max(p[i][2] for i in lado) >= 0.4:
                for i in lado:
                    x, y, v = p[i]
                    if 0.15 <= v < 0.5 and 0 <= x <= W and 0 <= y <= H:
                        cajas.append((max(0.0, x - 0.25 * s), max(0.0, y - 0.15 * s),
                                      min(float(W), x + 0.25 * s), min(float(H), y + 0.3 * s)))
        # el borde de abajo de la persona (ruedo, vestido ancho, pies) se ve adentro de la foto: el recorte no
        # lo puede cortar y deja aire abajo (Pablo, JPH01561 de Gianella: sentada con vestido de 15, sin
        # rodillas ni pies visibles, el recorte quedaba justo en el ruedo)
        if sil and sil[2] < 0.98 * H:
            aire_sil = max(0.4 * s, 0.05 * H)
            cajas.append((max(0.0, sil[0]), max(0.0, sil[2] - 0.05 * H),
                          min(float(W), sil[1]), min(float(H), sil[2] + aire_sil)))
        if pies is not None:
            ys = [p[i][1] for i in PIES if p[i][2] >= 0.4 and 0 <= p[i][1] <= H and 0 <= p[i][0] <= W]
            # pies tapados (botas oscuras, la cadena de la escalera, el vestido): el modelo los ubica igual pero
            # con poca seguridad. Si las rodillas se ven y los pies caen adentro de la foto, debajo de las
            # rodillas, es cuerpo entero (Pablo, JPH01074 de Umma: pies con 0,1-0,2 y el recorte los pegaba al borde)
            rod = [p[i][1] for i in RODILLAS if p[i][2] >= 0.25]
            # Como esa ubicacion es dudosa (con vestido largo queda arriba del ruedo, DSC09579 de Umma), el borde
            # de abajo no sube: se toma el pie en el borde de la foto y el recorte solo se cierra desde arriba.
            if not ys and rod and any(p[i][2] >= 0.1 and max(rod) < p[i][1] <= H and 0 <= p[i][0] <= W for i in PIES):
                ys = [float(H)]
            # el vestido largo llega mas abajo que los pies: manda el borde de abajo de la silueta
            # (Pablo, DSC09579 de Umma: el recorte cortaba el ruedo)
            if ys and sil and sil[2] > max(ys):
                ys.append(min(float(H), sil[2]))
            if ys:
                pies.append((max(ys), s))
    return cajas


def _encerrar(cx, cy, w, prop, ang, W, H, cajas, w_max):
    """Mueve y agranda (hasta w_max) el recorte para que contenga todas las cajas y entre en la foto
    girada. Devuelve (cx, cy, w) o None si no se puede."""
    if not cajas:
        return cx, cy, w
    a = math.radians(ang)
    Rm = _rot(-a)
    pts = []
    for x0, y0, x1, y1 in cajas:
        pts += [(x0, y0), (x1, y0), (x0, y1), (x1, y1)]
    q = (Rm @ np.array(pts, float).T).T  # puntos en el sistema del recorte girado
    d0 = Rm @ np.array([cx, cy])
    for w2 in np.unique(np.clip(np.concatenate([[w], np.linspace(w, w_max, 13)]), 0, w_max)):
        h2 = w2 / prop
        lo = q.max(0) - np.array([w2 / 2, h2 / 2])
        hi = q.min(0) + np.array([w2 / 2, h2 / 2])
        if np.any(lo > hi + 1e-6):
            continue
        cands = [np.clip(d0, lo, hi)]
        for tx in np.linspace(0, 1, 7):
            for ty in np.linspace(0, 1, 7):
                cands.append(lo + (hi - lo) * np.array([tx, ty]))
        cands.sort(key=lambda d: float(np.hypot(*(d - d0))))
        for d in cands:
            c = _rot(a) @ d
            if _cabe(c[0], c[1], w2, h2, ang, W, H):
                return float(c[0]), float(c[1]), float(w2)
    return None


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


def _piel(img):
    """Mascara de piel (YCrCb), sin puntitos sueltos."""
    ycc = cv2.cvtColor(img, cv2.COLOR_BGR2YCrCb)
    m = cv2.inRange(ycc, (40, 135, 85), (250, 180, 128))
    k = np.ones((3, 3), np.uint8)
    return cv2.morphologyEx(m, cv2.MORPH_OPEN, k) > 0


def _no_cortar_manos(img, cx, cy, w, prop, fw, w_max, ang, cs):
    """Si el borde del recorte parte al medio una mancha de piel del tamano de una mano o un brazo,
    abre el recorte para que entre entera. Solo cuentan manchas cerca de una cara (donde puede haber
    una mano): las grandes (paredes, luces calidas) o lejanas (zapatos, piso de madera) no.
    Devuelve (cx, cy, w) o None si no entra ni abriendo hasta el maximo."""
    H, W = img.shape[:2]
    piel = _piel(img).astype(np.uint8)
    n, _, est, _ = cv2.connectedComponentsWithStats(piel, connectivity=8)
    chico, grande = 0.06 * fw * fw, 3.0 * fw * fw
    h = w / prop
    izq, der, arr, aba = cx - w / 2, cx + w / 2, cy - h / 2, cy + h / 2
    for i in range(1, n):
        x, y, bw, bh, area = est[i]
        if not (chico <= area <= grande) or bw > 2.5 * fw or bh > 4 * fw:
            continue
        mx, my = x + bw / 2, y + bh / 2
        if not any(fx - 2.5 * ff <= mx <= fx + 3.5 * ff and fy <= my <= fy + 5.5 * fh
                   for fx, fy, ff, fh, _, _ in cs):
            continue
        x1, y1 = x + bw, y + bh
        if y1 < arr or y > aba or x1 < izq or x > der:
            continue  # afuera del todo: no se ve cortada
        if x < izq < x1 and (izq - x) < 0.95 * bw:
            izq = min(izq, x - 0.15 * fw)
        if x < der < x1 and (x1 - der) < 0.95 * bw:
            der = max(der, x1 + 0.15 * fw)
        if y < aba < y1 and (y1 - aba) < 0.95 * bh:
            aba = max(aba, y1 + 0.15 * fw)
    izq, der, aba = max(0.0, izq), min(float(W), der), min(float(H), aba)
    w2 = max(der - izq, (aba - arr) * prop)
    if w2 <= w + 1 and der - izq <= w + 1:
        return cx, cy, w
    if w2 > w_max:
        return None
    cx2 = min(max((izq + der) / 2, der - w2 / 2), izq + w2 / 2)
    cy2 = arr + w2 / prop / 2
    for t in np.linspace(0, 1, 41):
        px, py = cx2 + (W / 2 - cx2) * t, cy2 + (H / 2 - cy2) * t
        if (_cabe(px, py, w2, w2 / prop, ang, W, H) and px - w2 / 2 <= izq + 1 and px + w2 / 2 >= der - 1
                and py + w2 / prop / 2 >= aba - 1):
            return px, py, w2
    return None


# ---------------------------------------------------------------- verticales (Upright de Lightroom)
# Pablo, 2026-12-11: "enderezar por horizonte y lineas verticales (paredes, columnas)". El giro ya lo hace
# inclinacion(); lo nuevo son las verticales que se juntan (camara mirando para arriba o para abajo). Eso lo
# corrige Lightroom con Upright "Vertical" (PerspectiveUpright = 4), que tambien nivela. Solo en fotos con mucha
# arquitectura y sin gente grande (el gran angular a 16 mm en grupos da -10 grados y no hay que tocarlo: la
# gente se estira). Probado en Nathali y Roman (380 fotos): JPH07688-90 (puerta del salon), JPH07627, JPH07680.
UPRIGHT_MIN, UPRIGHT_MAX = 1.5, 5.0   # grados de convergencia en los bordes
UPRIGHT_APOYO = 3.0                   # largo de las verticales que coinciden / diagonal
UPRIGHT_EXTENSION = 0.85              # las verticales tienen que cubrir casi todo el ancho
UPRIGHT_GIRO = 3.5                    # si ademas esta muy girada, es una escena rara: no se toca
UPRIGHT_CARA = 0.12                   # cara mas ancha que esto (fraccion del ancho): retrato, no se toca


def perspectiva(img):
    """Convergencia de las verticales (keystone). Devuelve (grados, apoyo): grados = cuanto se inclinan hacia
    adentro las verticales de los bordes respecto de las del centro (positivo: se juntan arriba, camara mirando
    hacia arriba). None si no hay suficientes verticales."""
    gris = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    H, W = gris.shape
    diag = math.hypot(W, H)
    lineas = cv2.createLineSegmentDetector(cv2.LSD_REFINE_STD).detect(cv2.GaussianBlur(gris, (3, 3), 0))[0]
    if lineas is None: return None
    xs, ts, ps = [], [], []
    for x1, y1, x2, y2 in lineas[:, 0]:
        largo = math.hypot(x2 - x1, y2 - y1)
        if largo < diag * 0.03: continue
        if y2 < y1: x1, y1, x2, y2 = x2, y2, x1, y1   # de arriba (y1) hacia abajo (y2)
        a = math.degrees(math.atan2(x2 - x1, y2 - y1))  # 0 = vertical; + = baja hacia la derecha
        if abs(a) > 15: continue
        xs.append(((x1 + x2) / 2 / W) - 0.5); ts.append(a); ps.append(largo)
    if len(xs) < 6: return None
    xs, ts, ps = map(np.array, (xs, ts, ps))
    # ajuste robusto t = r + k*x (r: giro comun, k: convergencia)
    w = ps.copy()
    for _ in range(5):
        A = np.stack([np.ones_like(xs), xs], 1) * np.sqrt(w)[:, None]
        r, k = np.linalg.lstsq(A, ts * np.sqrt(w), rcond=None)[0]
        res = ts - (r + k * xs)
        w = ps / (1 + (res / 0.7) ** 2)
    buenos = np.abs(ts - (r + k * xs)) < 0.8
    apoyo = ps[buenos].sum() / diag
    extension = xs[buenos].max() - xs[buenos].min() if buenos.any() else 0
    return float(k * 0.5), float(r), float(apoyo), float(extension)
def pide_upright(img):
    """Convergencia (grados) si la foto pide Upright vertical; None si no."""
    p = perspectiva(img)
    if p is None:
        return None
    conv, giro, apoyo, extension = p
    if not (UPRIGHT_MIN <= abs(conv) <= UPRIGHT_MAX and apoyo >= UPRIGHT_APOYO and extension >= UPRIGHT_EXTENSION
            and abs(giro) <= UPRIGHT_GIRO):
        return None
    W = img.shape[1]
    if any(c[2] / W > UPRIGHT_CARA for c in caras(img)):
        return None
    return conv


def calcular_recorte(img, ps=None):
    """(cx, cy, w, h, ang, motivo) en pixeles de la imagen que se ve, o None si no hace falta tocarla.
    ps: poses ya calculadas (para pruebas); si es None las calcula."""
    H, W = img.shape[:2]
    prop = W / H
    ang0 = inclinacion(img)
    if ang0 is None or abs(ang0) < 0.4 or abs(ang0) > 5.5:
        ang0 = 0.0
    cs = [c for c in caras(img) if c[5] >= 0.75]
    pies = []
    cajas = puntos_clave(img, cs, ps, pies)
    # si al enderezar se pierden pies o manos, se endereza menos (y si ni derecha entra, no se toca)
    for ang in dict.fromkeys([ang0, ang0 * 2 / 3, ang0 / 3, 0.0]):
        if ang and abs(ang) < 0.4:
            continue
        r = _recorte_con_angulo(img, ang, cs, cajas, pies)
        if r is None:
            continue
        cx, cy, w = r
        motivos = []
        if ang:
            motivos.append(f"enderezar {ang:+.1f}" + (" (menos, por la pose)" if abs(ang - ang0) > 0.05 else ""))
        if w < W * 0.985 or abs(cx - W / 2) > W * 0.015 or abs(cy - H / 2) > H * 0.015:
            motivos.append(f"encuadre {100 * w / W:.0f}%")
        if not motivos:
            return None
        return cx, cy, w, w / prop, ang, " ".join(motivos)
    return None


def _recorte_con_angulo(img, ang, cs, cajas, pies=()):
    """(cx, cy, w) con ese giro, o None si con ese giro no entran los puntos clave."""
    H, W = img.shape[:2]
    prop = W / H
    # tamano maximo con el giro, centrado
    w_max = _mas_grande(W / 2, H / 2, prop, ang, W, H)
    cx, cy, w = W / 2, H / 2, w_max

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
            # de cuerpo entero se puede cerrar un poco mas (el piso fija abajo y lo que sobra es telon o techo):
            # Pablo cerro JPH08386 al 86%
            w_obj = max((x1 - x0) * 1.2, (y1 - y0) * 1.15 * prop, w_max * (0.86 if pies else 0.90))
        else:
            w_obj = w_max
        w = min(w_max, w_obj)
        # horizontal: centrado en las personas; vertical: ojos en el tercio de arriba
        cx = sx
        cy = ojos + (0.5 - 1 / 3) * (w / prop)
        # cuerpo entero (se ven los pies): ojos en el tercio de arriba (37% del alto) y piso con aire: debajo
        # de los pies queda un 15% del alto del recorte, o hasta el borde de la foto si no hay tanto.
        # Pablo, 13/12 (Guada): DSC08383 lo cerro al 92% con el borde de abajo en el de la foto y los ojos al
        # 38%; en DSC08435 y DSC08450 los ojos ya estaban en el tercio y cerrar al piso era "inutil". En el
        # escenario (JPH08386) el borde sube hasta dejar ese 15% y saca los discos plateados de adelante.
        # Si para eso hay que cerrar menos de un 4%, no se cierra.
        if pies and len(cs) <= 3 and (x1 - x0) < W * 0.55:
            pie = max(y for y, e in pies)
            aire = max(0.45 * e for y, e in pies)
            h_min = max(w_max * 0.86, (x1 - x0) * 1.2) / prop
            h = max(h_min, (pie + aire - ojos) / 0.63, (pie - ojos) / 0.48)
            if pie + max(aire, 0.15 * h) > H:
                h = max(h_min, (H - ojos) / 0.63)
            h = min(h, w_max / prop)
            if h * prop > w_max * 0.96:
                h = w_max / prop
            w = h * prop
            cy = min(float(H), pie + max(aire, 0.15 * h)) - h / 2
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
        # que no deje afuera manos o brazos que quedan justo en el borde
        if w < w_max * 0.999:
            fw = float(np.mean([c[2] for c in cs]))
            r = _no_cortar_manos(img, cx, cy, w, prop, fw, w_max, ang, cs)
            if r is None:
                cx, cy, w = W / 2, H / 2, w_max
            else:
                cx, cy, w = r
    # pose: cabeza, manos, codos, rodillas y pies enteros
    return _encerrar(cx, cy, w, prop, ang, W, H, cajas, w_max)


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


def la_mejor(grupo):
    """La mejor de una tanda de casi iguales: primero la gente (gesto de calidad.py: ojos abiertos, mirando,
    sonriendo; Pablo 2026-12-11), y entre gestos parecidos la mas nitida. Sin gestos: la mas nitida."""
    orden = sorted(grupo, key=lambda x: x[3])
    rango = {x[0]: k / max(1, len(grupo) - 1) for k, x in enumerate(orden)}
    return max(grupo, key=lambda x: (x[4] if len(x) > 4 and x[4] is not None else 0) + 0.12 * rango[x[0]])[0]


def grupos_byn(items, umbral=13.0, max_seg=30.0):
    """items: lista de (numero, hora, huella, nitidez[, gesto]) en orden de toma.
    Devuelve [(numero, grupo, tam, mejor, pos)]: las que pasan a B&N con 1 de cada 3 (mejor=0), si vinieron
    gestos la mejor de cada tanda de 2 o mas (mejor=1, para las estrellas), y el resto de cada tanda (mejor=2):
    con esas Todo en un clic elige cuantas pasar segun el deslizador "Cuantas a blanco y negro".
    pos: lugar en la tanda (1 = la primera)."""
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
    hay_gestos = any(len(it) > 4 and it[4] is not None for it in items)
    for grupo in grupos:
        n = len(grupo)
        if n < 2:
            continue
        g += 1
        mejor = la_mejor(grupo)
        pos = {x[0]: k + 1 for k, x in enumerate(grupo)}
        if hay_gestos and any(x[4] is not None for x in grupo):
            salida.append((mejor, g, n, 1, pos[mejor]))
        if n < 3:
            salida.extend((x[0], g, n, 2, pos[x[0]]) for x in grupo if x[0] != mejor)
            continue
        ya = set()
        # una de cada 3, repartidas en la rafaga, nunca la mejor
        cuantas = n // 3
        for k in range(cuantas):
            tramo = grupo[k * 3:(k + 1) * 3] if k < cuantas - 1 else grupo[k * 3:]
            opciones = [x for x in tramo if x[0] != mejor] or tramo
            # la del medio del tramo (la que menos cambia la historia)
            elegida = opciones[len(opciones) // 2]
            salida.append((elegida[0], g, n, 0, pos[elegida[0]]))
            ya.add(elegida[0])
        salida.extend((x[0], g, n, 2, pos[x[0]]) for x in grupo if x[0] != mejor and x[0] not in ya)
    return salida


# ---------------------------------------------------------------- lista y salida
def leer_lista(ruta):
    filas = []
    with open(ruta, encoding="utf-8-sig") as fh:
        for linea in fh:
            p = linea.rstrip("\r\n").split("\t")
            if len(p) < 2:
                continue
            p += [""] * (6 - len(p))
            hora = float(p[3]) if p[3] else None
            try:  # 6a columna opcional: gesto de calidad.py (Todo en un clic), para elegir la mejor de cada tanda
                gesto = float(p[5])
            except ValueError:
                gesto = None
            filas.append((p[0], p[1], p[2], hora, p[4], gesto))
    return filas


def _trabajo_recorte(fila):
    numero, ruta, ori = fila[0], fila[1], fila[2]
    try:
        img, giros, _, _ = leer(ruta, ori)
        conv = pide_upright(img)
        if conv is not None:  # Upright rehace el recorte en Lightroom: no se manda uno propio
            return numero, (0.0, 0.0, 1.0, 1.0, 0.0, f"verticales {conv:+.1f} (Upright vertical)", 4)
        r = calcular_recorte(img)
        if r is None:
            return numero, None
        cx, cy, w, h, ang, motivo = r
        Hv, Wv = img.shape[:2]
        return numero, (*a_lightroom(cx, cy, w, h, ang, giros, Wv, Hv), motivo, 0)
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
            fh.write("numero\tCropLeft\tCropTop\tCropRight\tCropBottom\tCropAngle\tmotivo\tupright\n")
            n = 0
            for numero, r in res:
                if r is None or r[0] == "error":
                    continue
                L, T, R_, B, ang, motivo, upright = r
                fh.write(f"{numero}\t{L:.6f}\t{T:.6f}\t{R_:.6f}\t{B:.6f}\t{ang:.2f}\t{motivo}\t{upright}\n")
                n += 1
        os.replace(tmp, salida)
        print(f"{n} de {len(filas)} fotos con recorte")
    else:
        candidatas = [f for f in filas if f[4] != "-1"]
        candidatas.sort(key=lambda f: (f[3] is None, f[3] or 0, f[1]))
        hs = {n: (h, nit) for n, h, nit in _mapa(_trabajo_huella, candidatas)}
        items = [(f[0], f[3], hs[f[0]][0], hs[f[0]][1], f[5]) for f in candidatas if hs.get(f[0], (None,))[0] is not None]
        elegidas = grupos_byn(items)
        with open(tmp, "w", encoding="utf-8", newline="\n") as fh:
            fh.write("numero\tgrupo\ttam_grupo\tmejor\tpos\n")
            for numero, g, n, mejor, pos in elegidas:
                fh.write(f"{numero}\t{g}\t{n}\t{mejor}\t{pos}\n")
        os.replace(tmp, salida)
        byn = [e for e in elegidas if e[3] == 0]
        print(f"{len(byn)} fotos para blanco y negro en {len({e[1] for e in byn})} rafagas")


if __name__ == "__main__":
    main()
