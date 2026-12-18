"""La imagen dentro de la imagen: entre las fotos rechazadas busca caras NITIDAS (aunque el sujeto
principal este movido o fuera de foco) y propone un recorte 3:2 centrado en cada una.
Lo usa el plugin (Rescatar.lua): por cada cara nitida crea una copia virtual con ese recorte.

Uso:
  python rescatar.py buscar   <lista.txt> <salida.tsv>
  python rescatar.py muestras <lista.txt> <carpeta>      igual que buscar, y guarda una imagen por recorte

lista.txt:  una foto por linea "<numero>\t<ruta>\t<orientacion LR (AB, BC, CD, DA) o vacio>"
salida.tsv: numero, cara (1, 2, ...), CropLeft, CropTop, CropRight, CropBottom, exposicion (EV a sumar),
            nitidez (0 = la peor cara del evento de referencia, 1 = la mejor), motivo
            Solo salen las fotos con al menos una cara para rescatar.

Como decide (probado con la boda de Nathali y Roman, 22-11-2026, DSC09018: el chico del frente fuera de
foco y la senora de atras nitida; Pablo la recorto a mano a 3:2 con la cara a ~15% del ancho y los ojos en el tercio):
- Lee el RAW revelado a la mitad (no la vista previa de la camara, que con 1616 px no alcanza para
  medir caras chicas del fondo) y busca todas las caras con YuNet.
- Mide la nitidez de cada cara igual que "Rechazar fotos malas" (calidad.py: limpia el ruido y mide a
  escala de cara) y la compara contra referencia.json. Pasan las que quedan en el percentil NITIDA o mas.
- Descarta caras de perfil cerrado, cortadas por el borde o tan chicas que el recorte no se puede imprimir.
- Recorte: mismo formato que la foto (3:2 o 2:3), la cara ocupa ~15% del ancho (22% en vertical), los ojos
  en el tercio de arriba y la cara casi centrada de costado.
- Exposicion: si la cara queda mas oscura que la foto en general, sube hasta +0,8 EV (Pablo prefiere las
  caras luminosas). Nunca baja.
- Dos caras nitidas = dos copias virtuales, salvo que esten tan juntas que los recortes casi coincidan
  (entonces un solo recorte con las dos).
"""
import math
import os
import sys

AQUI = os.path.dirname(os.path.abspath(__file__))
os.environ.setdefault("GLOG_minloglevel", "2")  # MediaPipe: sin mensajes de arranque
os.environ.setdefault("TF_CPP_MIN_LOG_LEVEL", "2")
sys.path.insert(0, AQUI)
try:  # Lightroom lanza Python sin APPDATA: ver los paquetes del usuario
    from predecir_entorno import sumar_paquetes_de_usuario
    sumar_paquetes_de_usuario()
except ImportError:
    pass

import numpy as np  # noqa: E402
import cv2  # noqa: E402
import calidad  # noqa: E402

try:
    import rawpy
except ImportError:
    rawpy = None

EXTS_JPG = (".jpg", ".jpeg")

NITIDA_ACOMPANANTE = 0.30  # otra cara al menos asi de nitida: no se la corta por la mitad
NITIDA = float(os.environ.get("RESCATAR_NITIDA", "0.40"))  # (0.45 hasta 2026-12-08: dejaba afuera a la senora de DSC09025, 0.44) percentil de nitidez de cara (contra referencia.json) para rescatarla
CARA_MIN = 260         # px de ancho de cara en el archivo original (menos: el recorte sale muy chico)
RECORTE_MIN = 1800     # px de ancho minimo del recorte en el archivo original
MAX_AREA = 0.72        # si el recorte ocupa mas que esto de la foto, no es "otra foto": se saltea
CARA_EN_ANCHO = {True: 0.10, False: 0.15}   # ancho de cara / ancho del recorte (horizontal, vertical)
MAX_CARAS = 8  # una copia por cada cara nitida (Pablo, 2026-12-13); antes 3
EV_MAX = 0.8
OJOS_CERRADOS = 0.5      # eyeBlink de MediaPipe en los dos ojos: cerrados
CONFIANZA_SIN_OJOS = 0.88  # cara sin ojos para MediaPipe: solo si YuNet esta asi de seguro
MIRA_DE_COSTADO = 0.06   # nariz corrida mas que esto (en anchos de cara): mira de costado


# ---------------------------------------------------------------- lectura
def leer(ruta, orientacion=""):
    """(imagen BGR en la orientacion que se ve, giros, escala al original). Los RAW se revelan a la mitad."""
    if ruta.lower().endswith(EXTS_JPG):
        img = cv2.imdecode(np.fromfile(ruta, np.uint8), cv2.IMREAD_COLOR | cv2.IMREAD_IGNORE_ORIENTATION)
        if img is None:
            raise ValueError("no se pudo leer")
        giros = calidad.GIROS_EXIF.get(calidad._exif_orientacion_jpg(ruta), 0)
        escala = 1.0
    else:
        import lectura  # de a un archivo por vez (ver lectura.py)
        try:
            if rawpy is None:
                raise ValueError("falta rawpy para leer RAW")
            with rawpy.imread(lectura.abrir(ruta)) as r:
                giros = calidad.GIROS_LIBRAW.get(int(r.sizes.flip), 0)
                rgb = r.postprocess(half_size=True, user_flip=0, output_bps=8, use_camera_wb=True)
                img = cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR)
                escala = 2.0
        except Exception as e:
            # camara que este LibRaw no abre (Nikon Z5II, NEF HE/HE*...): la vista previa JPEG del RAW
            try:
                img, giros, tam = lectura.imagen_previa(ruta)
            except Exception:
                raise e
            escala = max(tam) / max(img.shape[:2]) if tam else 1.0
    if orientacion in calidad.GIROS_LR:
        giros = calidad.GIROS_LR[orientacion]
    return np.ascontiguousarray(np.rot90(img, giros)), giros, escala


_YUNET = None


def caras(img):
    """Caras en la imagen: (x, y, w, h, ojos_x, ojos_y, nariz_x, relacion_ojos, confianza)."""
    global _YUNET
    if _YUNET is None:
        modelo = None
        for c in (os.path.join(AQUI, "modelos", "face_detection_yunet_2023mar.onnx"),
                  os.path.join(os.path.dirname(AQUI), "modelos", "face_detection_yunet_2023mar.onnx")):
            if os.path.exists(c):
                modelo = c
                break
        if not modelo:
            raise RuntimeError("no encuentro modelos/face_detection_yunet_2023mar.onnx")
        _YUNET = cv2.FaceDetectorYN.create(modelo, "", (320, 320), 0.75, 0.3, 200)
    H, W = img.shape[:2]
    s = 1920 / max(H, W)
    chica = cv2.resize(img, (round(W * s), round(H * s)), interpolation=cv2.INTER_AREA)
    _YUNET.setInputSize((chica.shape[1], chica.shape[0]))
    _, det = _YUNET.detect(chica)
    out = []
    for d in (det if det is not None else []):
        v = [float(x) / s for x in d[:14]]
        x, y, w, h = v[:4]
        ex, ey = (v[4] + v[6]) / 2, (v[5] + v[7]) / 2
        out.append((x, y, w, h, ex, ey, v[8], abs(v[6] - v[4]) / max(w, 1), float(d[14])))
    return out


_OJOS = None  # FaceLandmarker de MediaPipe; False si no esta instalado o falta el modelo


def ojos_cerrados(img, cara):
    """True si la persona tiene los dos ojos cerrados (MediaPipe, blendshapes eyeBlinkLeft/Right).
    Medido en DSC09025 y DSC09106 (2026-12-08): ojos cerrados 0.61-0.75 en los dos, abiertos <= 0.41 en
    al menos uno. None si no se puede saber (sin MediaPipe, o no encuentra la cara)."""
    global _OJOS
    if _OJOS is None:
        _OJOS = False
        modelo = next((c for c in (os.path.join(AQUI, "modelos", "face_landmarker.task"),
                                   os.path.join(os.path.dirname(AQUI), "modelos", "face_landmarker.task"))
                       if os.path.exists(c)), None)
        if modelo:
            try:
                import mediapipe as mp
                from mediapipe.tasks.python import vision, BaseOptions
                with open(modelo, "rb") as fh:  # por contenido: la ruta puede tener acentos o '#'
                    datos = fh.read()
                op = vision.FaceLandmarkerOptions(base_options=BaseOptions(model_asset_buffer=datos),
                                                  output_face_blendshapes=True, num_faces=1)
                _OJOS = (mp, vision.FaceLandmarker.create_from_options(op))
            except Exception as ex:  # sin MediaPipe sigue igual que antes, sin mirar los ojos
                print("AVISO	sin deteccion de ojos cerrados: %s" % ex, file=sys.stderr)
                _OJOS = False
    if not _OJOS:
        return None
    mp, fl = _OJOS
    H, W = img.shape[:2]
    x, y, w, h = cara[:4]
    m = 0.5
    x0, y0 = int(max(0, x - m * w)), int(max(0, y - m * h))
    x1, y1 = int(min(W, x + w * (1 + m))), int(min(H, y + h * (1 + m)))
    p = cv2.cvtColor(img[y0:y1, x0:x1], cv2.COLOR_BGR2RGB)
    p = cv2.resize(p, (384, max(1, round(384 * p.shape[0] / p.shape[1]))), interpolation=cv2.INTER_AREA)
    res = fl.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=np.ascontiguousarray(p)))
    if not res.face_blendshapes:
        return None
    b = {k.category_name: k.score for k in res.face_blendshapes[0]}
    return min(b.get("eyeBlinkLeft", 0), b.get("eyeBlinkRight", 0)) >= OJOS_CERRADOS


# ---------------------------------------------------------------- recorte
def mirada(cara):
    """Hacia donde mira: nariz corrida respecto del medio de los ojos, en anchos de cara (<0: a la izquierda
    de la imagen). None si mira de frente."""
    x, y, w, h, ex, ey, nx = cara[:7]
    m = (nx - ex) / max(w, 1)
    return m if abs(m) >= MIRA_DE_COSTADO else None


def recorte_para(cara, W, H, fx=0.5):
    """Rectangulo (x0, y0, x1, y1) en la imagen que se ve, mismo formato que la foto. fx: donde queda el centro
    de la cara a lo ancho del recorte (1/3, 1/2, 2/3)."""
    x, y, w, h, ex, ey, nx, _, _ = cara
    horizontal = W >= H
    prop = W / H
    cw = w / CARA_EN_ANCHO[horizontal]
    ch = cw / prop
    cx = x + w / 2
    x0 = cx - fx * cw
    y0 = ey - ch / 3
    if cw > W or ch > H:  # no entra: el mas grande que entre
        e = min(W / cw, H / ch)
        cw, ch = cw * e, ch * e
        x0 = cx - fx * cw
        y0 = ey - ch / 3
    x0 = min(max(0, x0), W - cw)
    y0 = min(max(0, y0), H - ch)
    return x0, y0, x0 + cw, y0 + ch


def no_cortar(rect, todas, W, H):
    """Agranda el recorte (mismo formato, centrado en lo que ya tenia) para no cortar por la mitad la cabeza
    de otra persona que quedo en el borde. Si para eso tiene que pasar de MAX_AREA de la foto, la deja."""
    prop = (rect[2] - rect[0]) / (rect[3] - rect[1])
    for _ in range(4):
        x0, y0, x1, y1 = rect
        cortada = None
        for c in todas:
            # cabeza con pelo: la caja de la cara un poco agrandada
            cx0, cy0 = c[0] - 0.2 * c[2], c[1] - 0.3 * c[3]
            cx1, cy1 = c[0] + 1.2 * c[2], c[1] + 1.1 * c[3]
            dentro = max(0, min(x1, cx1) - max(x0, cx0)) * max(0, min(y1, cy1) - max(y0, cy0))
            area = (cx1 - cx0) * (cy1 - cy0)
            if 0.15 * area < dentro < 0.85 * area:
                cortada = (cx0, cy0, cx1, cy1)
                break
        if not cortada:
            return rect
        u = (min(x0, cortada[0]), min(y0, cortada[1]), max(x1, cortada[2]), max(y1, cortada[3]))
        uw, uh = u[2] - u[0], u[3] - u[1]
        nw = max(uw, uh * prop)
        nh = nw / prop
        if nw > W or nh > H or nw * nh > MAX_AREA * W * H:
            return rect
        # crecer manteniendo la cara elegida donde estaba (proporcionalmente)
        fx = (x0 - u[0]) / max(1, uw - (x1 - x0)) if uw > x1 - x0 else 0.5
        nx0 = u[0] - (nw - uw) * 0.5
        ny0 = y0 - (nh - (y1 - y0)) * ((y0 - u[1]) > 0 and 1.0 or 0.33)
        ny0 = min(ny0, u[1])
        nx0 = min(max(0, nx0), W - nw)
        ny0 = min(max(0, min(ny0, u[3] - nh) if ny0 + nh < u[3] else ny0), H - nh)
        rect = (nx0, ny0, nx0 + nw, ny0 + nh)
    return rect


def adentro(rect, otras):
    """Cuantas de las otras caras entran (aunque sea en parte) en el recorte."""
    n = 0
    for c in otras:
        ix = min(rect[2], c[0] + c[2]) - max(rect[0], c[0])
        iy = min(rect[3], c[1] + c[3]) - max(rect[1], c[1])
        if ix > 0.3 * c[2] and iy > 0.3 * c[3]:
            n += 1
    return n


def encuadrar(cara, otras, W, H):
    """Ley de la mirada y espacio negativo (Pablo, 2026-12-08, DSC09025): la cara va en un tercio y el aire
    queda hacia donde mira. Si mira de frente, el tercio que deja la cara mas sola (menos caras nitidas de
    otros adentro); el centro solo si los dos tercios meten mas gente."""
    m = mirada(cara)
    if m is not None:
        candidatos = [2 / 3 if m < 0 else 1 / 3]
    else:
        candidatos = [2 / 3, 1 / 3, 0.5]
    mejor = None
    for i, fx in enumerate(candidatos):
        rect = no_cortar(recorte_para(cara, W, H, fx), otras, W, H)
        area = (rect[2] - rect[0]) * (rect[3] - rect[1])
        # menos gente adentro, despues el recorte mas chico (no tuvo que agrandarse), despues el orden
        clave = (adentro(rect, otras), round(area / (W * H), 2), i)
        if mejor is None or clave < mejor[0]:
            mejor = (clave, rect)
    return mejor[1]


def primer_plano(cara, otras, todas, W, H, escala):
    """Cabeza y hombros de una cara, para cuando el plano con el cuerpo entero no entra (JPH08924: el chico de
    la guitarra tiene las manos a la altura de la cadera y respetar manos y piernas pedia la foto entera) y en
    las fotos de grupo: una copia por cada cara nitida (Pablo, 2026-12-13), aunque toque a los de al lado.
    El borde de abajo pasa por el pecho; la cara en el tercio de arriba y aire hacia donde mira. De las
    posiciones posibles a lo ancho, la que menos cabezas parte por la mitad."""
    x, y, w, h, ex, ey = cara[:6]
    prop = W / H
    cw = max(w / 0.22, RECORTE_MIN / escala)
    ch = cw / prop
    if cw > W or ch > H:
        return None
    y0 = min(max(0.0, ey - ch / 3), H - ch)
    if y0 > y - 0.3 * h:  # no cortar la parte de arriba de la cabeza
        return None
    m = mirada(cara)
    orden = [0.5, 1 / 3, 2 / 3] if m is None else ([2 / 3, 0.5, 1 / 3] if m < 0 else [1 / 3, 0.5, 2 / 3])

    def partidas(r):
        n = 0
        for o in todas:
            if o is cara:
                continue
            # la cabeza con pelo, no solo la caja de la cara
            cx0, cy0, cx1, cy1 = o[0] - 0.2 * o[2], o[1] - 0.3 * o[3], o[0] + 1.2 * o[2], o[1] + 1.1 * o[3]
            ix = max(0.0, min(r[2], cx1) - max(r[0], cx0))
            iy = max(0.0, min(r[3], cy1) - max(r[1], cy0))
            area = (cx1 - cx0) * (cy1 - cy0)
            if 0.05 * area < ix * iy < 0.95 * area:
                n += 1
        return n

    mejor = None
    for k, fx in enumerate(orden):
        x0 = min(max(0.0, x + w / 2 - fx * cw), W - cw)
        r = (x0, y0, x0 + cw, y0 + ch)
        clave = (partidas(r), k)
        if mejor is None or clave < mejor[0]:
            mejor = (clave, r)
    return mejor[1]


# ---------------------------------------------------------------- cuerpos (pose)
# 2026-12-11, Pablo (JPH08825, Entrega de diplomas del jardin 10-12): con tres senoras nitidas el recorte
# cortaba brazos y manos abajo, pasaba por la cadera y dejaba mucho aire a los costados. Su recorte: las
# tres enteras hasta debajo de las manos, caras en el tercio de arriba, ajustado a lo ancho.
# Con MediaPipe Pose (encuadre.poses, modelos/pose_landmarker_full.task) cada persona que queda en el
# recorte entra con cabeza, codos y manos, y el borde de abajo no pasa justo por la cadera ni la rodilla.
CABEZA = tuple(range(0, 11))
BRAZOS = (11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22)  # hombros, codos, munecas y dedos
CADERAS, RODILLAS = (23, 24), (25, 26)
PIES = (27, 28, 29, 30, 31, 32)  # tobillos, talones y puntas
# 2026-12-12, Pablo (DSC07426, Cintia y Alex: los novios bailando): el recorte cortaba a los dos por los muslos,
# el velo de la novia y la espalda del novio. El novio no contaba porque de perfil no se le detectaba la cara.
# Reglas de composicion que valen para todos los que quedan en el recorte:
# - cuenta toda persona con la cabeza adentro y del tamano de la elegida (a la misma distancia), tenga o no
#   cara detectada;
# - el borde de abajo nunca pasa por las piernas (entre la cadera y los pies): o queda arriba de la cadera
#   con las manos enteras, o baja hasta debajo de los pies (cuerpo entero apoyado en el piso);
# - aire a los costados del cuerpo (velo, vestido, espalda, codos): no solo los puntos de la pose;
# - si respetando todo eso el recorte ya no es "otra foto" (MAX_AREA), no se recorta.
# Ejemplos de composicion que mando Pablo (composicion-fotografica.zip, 12 escenas con recortes buenos y malos):
# - plano entero: margen sobre la cabeza y debajo de los pies (no pegar el borde al pelo ni a los zapatos);
# - plano americano / medio: el borde de abajo lejos de las rodillas y de la cadera, nunca justo encima;
# - primer plano: no cortar la parte alta de la cabeza;
# - mirada y movimiento: el aire queda hacia donde mira o avanza (ley de la mirada, ver encuadrar()).
AIRE_CABEZA = 0.45 # sobre los ojos, en anchos de hombros: pelo y un poco de aire (escena "entero")


def personas(img, cs=()):
    """[(pose, escala)] de cada persona: pose = 33 (x, y, visibilidad) en pixeles; escala = ancho de hombros.
    Ademas de la foto entera mira alrededor de cada cara: con alguien grande y borroso adelante (JPH08829)
    el detector no ve a la gente de atras si mira la foto entera."""
    try:
        import encuadre
    except Exception:
        return []
    H, W = img.shape[:2]
    todas = list(encuadre.poses(img))
    for c in cs:
        x, y, w, h = c[:4]
        x0, y0 = int(max(0, x - 3 * w)), int(max(0, y - 1.5 * h))
        x1, y1 = int(min(W, x + 4 * w)), int(min(H, y + 9 * h))
        if x1 - x0 < 50 or y1 - y0 < 50:
            continue
        for p in encuadre.poses(np.ascontiguousarray(img[y0:y1, x0:x1])):
            todas.append([(px + x0, py + y0, v) for px, py, v in p])
    out = []
    for p in todas:
        s = math.hypot(p[11][0] - p[12][0], p[11][1] - p[12][1])
        # la misma persona vista dos veces (foto entera y alrededor de su cara): queda una
        if any(math.hypot(p[0][0] - q[0][0], p[0][1] - q[0][1]) < 0.3 * max(s, t, 1) for q, t in out):
            continue
        out.append((p, s))
    return out


def _cajas(p, s, idx, m, W, H):
    out = []
    for i in idx:
        x, y, v = p[i]
        if v >= 0.5 and 0 <= x <= W and 0 <= y <= H:
            out.append((max(0.0, x - m * s), max(0.0, y - m * s), min(float(W), x + m * s), min(float(H), y + m * s)))
    return out


def _cruza(r, b):
    """La caja b queda partida por un borde del recorte r (una parte adentro y otra afuera)."""
    ix = min(r[2], b[2]) - max(r[0], b[0])
    iy = min(r[3], b[3]) - max(r[1], b[1])
    adentro = ix > 0 and iy > 0
    entera = r[0] <= b[0] and r[1] <= b[1] and b[2] <= r[2] and b[3] <= r[3]
    return adentro and not entera


def _respetar(rect, vecinos, gente, W, H, borrosas=()):
    """Ajusta el recorte para que nadie de vecinos (la cara elegida y la gente a su misma distancia) cuya
    cabeza entre quede cortado: cabeza, brazos y manos enteros, y
    con dos o mas personas, hasta debajo de la cadera (como el recorte de Pablo en JPH08825). Lo centra en
    la gente (sin aire de mas a los costados). Devuelve el recorte, o None si para no cortar a nadie habria
    que pasar de MAX_AREA de la foto (entonces no es "otra foto")."""
    if not gente:
        return rect
    prop = (rect[2] - rect[0]) / (rect[3] - rect[1])
    solo = rect[2] - rect[0]  # ancho del retrato de una persona (ley de la mirada)
    m = min(W, H)
    # escala de la persona elegida (vecinos[0] es su cara): con ella se reconoce a quien esta a su misma distancia
    s_ref = 1.6 * vecinos[0][2] if vecinos else 0.0
    r = rect
    for _ in range(5):
        # quienes estan: los vecinos con la cabeza adentro. Los borrosos de adelante (DSC09018, el chico del
        # frente) no cuentan: si se los corta no pasa nada, y meterlos arruinaria el recorte
        cuerpos = []
        for p, s in gente:
            s = max(s, 0.04 * m)
            pts = [(x, y) for x, y, v in (p[i] for i in CABEZA) if v > 0.5]
            if not pts:
                continue
            mx, my = np.mean(pts, axis=0)
            suya = [c for c in vecinos
                    if c[0] - 0.3 * c[2] <= mx <= c[0] + 1.3 * c[2] and c[1] - 0.3 * c[3] <= my <= c[1] + 1.3 * c[3]]
            # alguien cuya cara se ve pero esta fuera de foco: en el segundo intento no cuenta (JPH08924, Entrega
            # Diplomas Primaria: el chico nitido de la guitarra no salia porque el companero borroso de al lado,
            # a la misma distancia, no entraba en el recorte)
            if any(c[0] - 0.3 * c[2] <= mx <= c[0] + 1.3 * c[2] and c[1] - 0.3 * c[3] <= my <= c[1] + 1.3 * c[3]
                   for c in borrosas):
                continue
            if suya:
                # de perfil los hombros se ven angostos: la escala sale tambien de la cara (novia de DSC09003)
                s = max(s, 1.6 * max(c[2] for c in suya))
            elif s_ref and 0.6 * s_ref <= s <= 1.8 * s_ref:
                s = max(s, s_ref)  # sin cara detectada (de perfil, el novio de DSC07426) pero a la misma distancia
            else:
                continue
            if r[0] - 0.15 * s <= mx <= r[2] + 0.15 * s and r[1] - 0.15 * s <= my <= r[3] + 0.15 * s:
                cuerpos.append((p, s, my))
        if not cuerpos:
            return r
        # cabezas de los vecinos que el recorte toca, aunque la pose no los vea (el novio de DSC09003)
        cajas = []
        for c in vecinos:
            cab = (max(0.0, c[0] - 0.2 * c[2]), max(0.0, c[1] - 0.3 * c[3]),
                   min(float(W), c[0] + 1.2 * c[2]), min(float(H), c[1] + 1.1 * c[3]))
            if min(r[2], cab[2]) > max(r[0], cab[0]) and min(r[3], cab[3]) > max(r[1], cab[1]):
                cajas.append(cab)
        for p, s, _ in cuerpos:
            cajas += _cajas(p, s, CABEZA, 0.35, W, H)
            # aire sobre la cabeza: el pelo sigue mas arriba que los puntos de la cara
            ys = [p[i][1] for i in (1, 2, 3, 4, 5, 6) if p[i][2] >= 0.5]
            if ys:
                xc = p[0][0]
                cajas.append((xc, max(0.0, min(ys) - AIRE_CABEZA * s), xc, max(0.0, min(ys) - AIRE_CABEZA * s)))
            cajas += _cajas(p, s, BRAZOS, 0.22, W, H)
            # aire a los costados del cuerpo: velo, vestido, espalda (los puntos de la pose van por el centro)
            for i in (11, 12, 23, 24):
                x, y, v = p[i]
                if v >= 0.5 and 0 <= x <= W and 0 <= y <= H:
                    cajas.append((max(0.0, x - 0.6 * s), y, min(float(W), x + 0.6 * s), y))
            # la mano entera y lo que sostiene (ramo, copa): la pose marca muneca y nudillos, pero la mano y el
            # ramo siguen mas abajo (DSC09003: el borde pasaba por los dedos de la novia y cortaba el ramo)
            for i in (15, 16, 17, 18, 19, 20, 21, 22):
                x, y, v = p[i]
                if v >= 0.5 and 0 <= x <= W and 0 <= y <= H:
                    cajas.append((max(0.0, x - 0.45 * s), max(0.0, y - 0.3 * s),
                                  min(float(W), x + 0.45 * s), min(float(H), y + 0.9 * s)))
        if len(cuerpos) >= 2:
            for p, s, _ in cuerpos:
                for i in CADERAS:
                    x, y, v = p[i]
                    if v >= 0.5 and 0 <= y <= H:
                        cajas.append((x, y, x, min(float(H), y + 0.4 * s)))
        else:
            # una persona: el borde de abajo no puede pasar justo por la cadera o la rodilla
            p, s, _ = cuerpos[0]
            for i in CADERAS + RODILLAS:
                x, y, v = p[i]
                if v >= 0.5 and y - 0.25 * s <= r[3] <= y + 0.25 * s:
                    cajas.append((x, y, x, min(float(H), y + 0.4 * s)))
            if not any(_cruza(r, b) for b in cajas):
                return r  # retrato de una sola persona que no corta nada: queda como estaba
        # piernas: si el borde de abajo pasaria entre la cadera y los pies de alguien, baja hasta los pies
        abajo = max(b[3] for b in cajas)
        for p, s, _ in cuerpos:
            cad = [p[i][1] for i in CADERAS if p[i][2] >= 0.5]
            if not cad or abajo < min(cad) - 0.1 * s:
                continue
            pies = [p[i][1] for i in PIES if p[i][2] >= 0.3 and p[i][1] <= H]
            fondo = min(float(H), max(pies) + 0.25 * s) if pies else float(H)
            xs = [p[i][0] for i in CADERAS + RODILLAS + PIES if p[i][2] >= 0.3]
            xc = float(np.mean(xs)) if xs else p[23][0]
            cajas.append((max(0.0, xc - 0.5 * s), fondo, min(float(W), xc + 0.5 * s), fondo))
        x0 = min(b[0] for b in cajas)
        y0 = min(b[1] for b in cajas)
        x1 = max(b[2] for b in cajas)
        y1 = max(b[3] for b in cajas)
        w = max((x1 - x0) * 1.06, (y1 - y0) * 1.06 * prop)
        if len(cuerpos) == 1:
            w = max(w, solo)
        h = w / prop
        if w > W or h > H:
            return None
        ojos = float(np.mean([my for _, _, my in cuerpos]))
        ny0 = ojos - h / 3                     # ojos en el tercio de arriba
        ny0 = min(max(ny0, y1 - h), y0)        # sin dejar afuera cabezas ni manos
        if len(cuerpos) == 1:                  # una sola persona: se mantiene la ley de la mirada
            nx0 = min(max(r[0], x1 - w), x0)
        else:
            nx0 = (x0 + x1) / 2 - w / 2        # centrado en la gente
        nx0 = min(max(0.0, nx0), W - w)
        ny0 = min(max(0.0, ny0), H - h)
        nuevo = (nx0, ny0, nx0 + w, ny0 + h)
        if all(abs(a - b) < 1 for a, b in zip(nuevo, r)):
            break
        r = nuevo
    if (r[2] - r[0]) * (r[3] - r[1]) > MAX_AREA * W * H:
        return None
    return r


def respetar_cuerpos(rect, vecinos, gente, W, H, borrosas=()):
    r = _respetar(rect, vecinos, gente, W, H, borrosas)
    if r is None or (r[2] - r[0]) * (r[3] - r[1]) > MAX_AREA * W * H:
        return None
    return r


def iou(a, b):
    ix = max(0, min(a[2], b[2]) - max(a[0], b[0]))
    iy = max(0, min(a[3], b[3]) - max(a[1], b[1]))
    inter = ix * iy
    area = lambda r: (r[2] - r[0]) * (r[3] - r[1])
    return inter / (area(a) + area(b) - inter + 1e-9)


def a_lightroom(rect, giros, W, H):
    """Rectangulo de la imagen que se ve -> CropLeft/Top/Right/Bottom de Lightroom (arreglo guardado, 0..1)."""
    def g(x, y):
        u, v = x / W, y / H
        if giros == 1:
            return 1 - v, u
        if giros == -1:
            return v, 1 - u
        if giros == 2:
            return 1 - u, 1 - v
        return u, v
    a, b = g(rect[0], rect[1]), g(rect[2], rect[3])
    f = lambda v: min(1.0, max(0.0, float(v)))
    return f(min(a[0], b[0])), f(min(a[1], b[1])), f(max(a[0], b[0])), f(max(a[1], b[1]))


def lum(img):
    """Luminancia lineal 0..1."""
    lin = (img.astype(np.float32) / 255) ** 2.2
    return lin[..., 0] * 0.0722 + lin[..., 1] * 0.7152 + lin[..., 2] * 0.2126


def exposicion(img, cara, rect):
    """EV a sumar para que la cara no quede mas oscura que el recorte (nunca baja)."""
    x, y, w, h = [int(v) for v in cara[:4]]
    piel = lum(img[y + h // 4:y + 3 * h // 4, x + w // 4:x + 3 * w // 4])
    x0, y0, x1, y1 = [int(v) for v in rect]
    todo = lum(img[y0:y1, x0:x1])
    yc, yt = float(np.median(piel)) + 1e-4, float(np.mean(todo)) + 1e-4
    ev = math.log2(1.5 * yt / yc) * 0.7
    return round(float(np.clip(ev, 0, EV_MAX)) * 20) / 20


# ---------------------------------------------------------------- una foto
def analizar(ruta, orientacion="", ref=None):
    ref = ref if ref is not None else calidad.cargar_referencia()
    img, giros, escala = leer(ruta, orientacion)
    H, W = img.shape[:2]
    gris = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    # la nitidez se mide a la escala de una foto de 6000 px, como en la referencia
    k = 6000 / max(H, W)
    gref = cv2.resize(gris, (round(W * k), round(H * k)), interpolation=cv2.INTER_AREA if k < 1 else cv2.INTER_CUBIC)
    elegidas = []
    medidas = []  # (cara, nitidez) de todas las caras medibles
    for c in caras(img):
        x, y, w, h = c[:4]
        if w * escala < 150:
            continue
        caja = [int(x * k), int(y * k), int((x + w) * k), int((y + h) * k)]
        m = calidad.medir_cara(gref, caja)
        pf = (calidad.pct(ref, "dl64", m["dl64"]) + calidad.pct(ref, "dl128", m["dl128"])) / 2
        medidas.append((c, pf, calidad.pct(ref, "snr", m["snr"])))
    # caras de otros que vale la pena no cortar: las mas o menos nitidas (las borrosas, mejor que queden afuera)
    # ojos cerrados: esa cara no se rescata, y tampoco se agranda un recorte para no cortarla (Pablo,
    # DSC09025: la deja afuera aunque quede cortada en el borde)
    estado = {id(c): ojos_cerrados(img, c) for c, pf, _ in medidas if pf >= NITIDA_ACOMPANANTE}
    medidas = [(c, pf, snr) for c, pf, snr in medidas if not estado.get(id(c))]
    acompanantes = [c for c, pf, _ in medidas if pf >= NITIDA_ACOMPANANTE]
    gente = None  # poses, solo si hay alguna cara para rescatar
    for c, pf, snr in medidas:
        x, y, w, h, ex, ey, nx, ojos, conf = c
        if w * escala < CARA_MIN or ojos < 0.25:
            continue
        if x < 2 or y < 2 or x + w > W - 2 or y + h > H - 2:
            continue
        if pf < NITIDA or snr < 0.15:
            continue
        # con MediaPipe andando, una "cara" en la que no encuentra ojos ni boca y que el detector tampoco da
        # por segura no es una cara (DSC09106/09107: manos levantadas, confianza 0.75-0.82; la novia de
        # perfil de DSC09003, que MediaPipe tampoco ve, tiene 0.90)
        if _OJOS and estado.get(id(c)) is None and conf < CONFIANZA_SIN_OJOS:
            continue
        otras = [o for o in acompanantes if o is not c]
        rect = encuadrar(c, otras, W, H)
        if gente is None:
            gente = personas(img, [m[0] for m in medidas])
        # gente a la misma distancia que la cara elegida (cara de tamano parecido), nitida o no: no se la parte
        vecinos = [c] + otras + [o for o, _, _ in medidas if o is not c and 0.7 <= o[2] / max(w, 1) <= 1.4]
        # si con toda esa gente no entra (multitud, DSC09018), solo las nitidas, y los de cara borrosa no cuentan
        borrosas = [o for o, opf, _ in medidas if o is not c and opf < NITIDA_ACOMPANANTE]
        plano = False
        r2 = respetar_cuerpos(rect, vecinos, gente, W, H) or respetar_cuerpos(rect, [c] + otras, gente, W, H, borrosas)
        if r2 is None:
            # el plano con los cuerpos no entra: primer plano de la cara (Pablo, 2026-12-13: "la idea es que
            # cree copias virtuales y encuadre rostros"; antes no recortaba nada, regla de DSC07426)
            r2 = primer_plano(c, otras, [m[0] for m in medidas], W, H, escala)
            plano = True
        if r2 is None:
            continue
        rect = r2
        rw, rh = rect[2] - rect[0], rect[3] - rect[1]
        if rw * escala < RECORTE_MIN or rw * rh > MAX_AREA * W * H:
            continue
        elegidas.append({"cara": c, "rect": rect, "nitidez": pf, "plano": plano})
    # las mas nitidas primero; si dos recortes casi coinciden, uno solo que tome a las dos
    elegidas.sort(key=lambda e: -e["nitidez"])
    finales = []
    for e in elegidas:
        # dos recortes casi iguales se juntan; los primeros planos de un grupo se solapan pero cada uno es de su cara
        tope = 0.85 if e.get("plano") else 0.5
        junta = next((f for f in finales if iou(f["rect"], e["rect"]) > tope), None)
        if junta:
            junta["otras"] = junta.get("otras", 0) + 1
            continue
        finales.append(e)
    finales = finales[:MAX_CARAS]
    for e in finales:
        e["ev"] = exposicion(img, e["cara"], e["rect"])
        e["lr"] = a_lightroom(e["rect"], giros, W, H)
    return img, finales


# ---------------------------------------------------------------- programa
def leer_lista(ruta):
    items = []
    with open(ruta, encoding="utf-8-sig") as fh:
        for linea in fh:
            p = linea.rstrip("\r\n").split("\t")
            if len(p) >= 2:
                items.append((p[0], p[1], p[2] if len(p) > 2 else ""))
    return items


_REF = None
_MUESTRAS = None


def _uno(item):
    global _REF
    num, ruta, ori = item
    try:
        if _REF is None:
            _REF = calidad.cargar_referencia()
        img, res = analizar(ruta, ori, _REF)
        if _MUESTRAS and res:
            base = os.path.splitext(os.path.basename(ruta))[0]
            for i, e in enumerate(res, 1):
                x0, y0, x1, y1 = [int(v) for v in e["rect"]]
                c = img[y0:y1, x0:x1].astype(np.float32) * (2 ** (e["ev"] / 2.2))
                c = np.clip(c, 0, 255).astype(np.uint8)
                c = cv2.resize(c, (900, round(900 * c.shape[0] / c.shape[1])), interpolation=cv2.INTER_AREA)
                cv2.imwrite(os.path.join(_MUESTRAS, f"{base}_{i}.jpg"), c, [cv2.IMWRITE_JPEG_QUALITY, 88])
        return num, [(e["lr"], e["ev"], e["nitidez"], e.get("otras", 0)) for e in res], None
    except Exception as ex:  # una foto ilegible no frena el resto
        return num, None, str(ex)


def _init(muestras, candado=None):
    global _MUESTRAS
    _MUESTRAS = muestras
    if candado is not None:
        import lectura
        lectura.iniciar(candado)


def correr(items, muestras=None):
    if len(items) <= 3:
        _init(muestras)
        return [_uno(i) for i in items]
    from multiprocessing import Pool
    procesos = max(1, min(8, (os.cpu_count() or 4) - 2))
    import lectura
    with Pool(procesos, initializer=_init, initargs=(muestras, lectura.candado())) as p:
        return list(p.imap(_uno, items, chunksize=1))


def main():
    if len(sys.argv) not in (4, 5) or sys.argv[1] not in ("buscar", "muestras"):
        print(__doc__)
        sys.exit(2)
    modo, lista, salida = sys.argv[1:4]
    if len(sys.argv) == 5:  # nitidez minima (Todo en un clic pide la mas baja y filtra con su deslizador)
        global NITIDA
        NITIDA = float(sys.argv[4])
        os.environ["RESCATAR_NITIDA"] = sys.argv[4]  # para los procesos hijos
    items = leer_lista(lista)
    muestras = None
    if modo == "muestras":
        os.makedirs(salida, exist_ok=True)
        muestras = salida
        salida = os.path.join(salida, "_rescates.tsv")
    tmp = salida + ".tmp"
    n = 0
    with open(tmp, "w", encoding="utf-8", newline="\n") as out:
        out.write("numero\tcara\tCropLeft\tCropTop\tCropRight\tCropBottom\texposicion\tnitidez\tmotivo\n")
        for num, res, err in correr(items, muestras):
            if res is None:
                out.write(f"{num}\t0\t\t\t\t\t\t\terror: {err}\n")
                continue
            for i, ((L, T, R, B), ev, pf, otras) in enumerate(res, 1):
                motivo = "cara nitida" + (f" (+{otras} al lado)" if otras else "")
                out.write(f"{num}\t{i}\t{L:.6f}\t{T:.6f}\t{R:.6f}\t{B:.6f}\t{ev:.2f}\t{pf:.2f}\t{motivo}\n")
                n += 1
    os.replace(tmp, salida)
    print(f"OK\t{n} recortes en {len(items)} fotos")


if __name__ == "__main__":
    main()
