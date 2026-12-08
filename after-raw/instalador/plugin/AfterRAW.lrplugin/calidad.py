"""Califica fotos de evento: nitidez de la cara principal, nitidez de la mejor zona de la foto y ruido.
Lo usa el plugin "Rechazar fotos malas" (Rechazar.lua).

Uso:
  python calidad.py medir    <lista.txt> <salida.tsv>      lo que llama el plugin
  python calidad.py calibrar <carpeta> <referencia.json>   arma la referencia con un evento ya revisado
  python calidad.py tabla    <carpeta> <salida.json>       medidas crudas de una carpeta (para revisar)

lista.txt: una foto por linea "<numero>\t<ruta>\t<orientacion LR (AB, BC, CD, DA) o vacio>"
salida.tsv: numero, veredicto (rechazar / dudosa / ok), puntaje (0 = peor), motivo

Por que asi (probado con el evento de Lucia/Eilyn, 1546 fotos):
- Con ISO 6400 o mas el ruido infla las medidas de nitidez comunes (Laplaciano): una cara movida y
  oscura sale "nitida" porque el grano tiene mucho borde fino. Aca primero se limpia el ruido
  (Non-Local Means con la fuerza que pide el ruido medido) y despues se mide, a la escala de la cara.
- Se mira la cara MAS GRANDE (el sujeto principal), no la mas nitida: en un abrazo movido siempre hay
  alguien atras con anteojos que sale nitido.
- La zona mas nitida de toda la foto cubre las fotos sin caras grandes (de espaldas, planos abiertos).
- Todo se compara contra la referencia (percentiles del evento calibrado), asi los cortes no dependen
  de la camara ni del tamano de la cara.
"""
import json
import os
import sys

AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, AQUI)
try:  # Lightroom lanza Python sin APPDATA: mismo arreglo que el otro plugin para ver los paquetes del usuario
    from predecir_entorno import sumar_paquetes_de_usuario
    sumar_paquetes_de_usuario()
except ImportError:
    pass

import numpy as np  # noqa: E402
import cv2  # noqa: E402

try:
    import rawpy
except ImportError:
    rawpy = None

EXTS_JPG = (".jpg", ".jpeg")
GIROS_LR = {"AB": 0, "DA": 1, "CD": 2, "BC": -1}
GIROS_LIBRAW = {0: 0, 3: 2, 5: 1, 6: -1}
GIROS_EXIF = {1: 0, 3: 2, 6: -1, 8: 1}
K_RUIDO = np.array([[1, -2, 1], [-2, 4, -2], [1, -2, 1]], np.float32)

# cortes sobre el puntaje (0 = la peor foto del evento de referencia, 1 = la mejor)
CORTE_RECHAZAR = 0.25
CORTE_DUDOSA = 0.31
# Intensidad (deslizador de Todo en un clic, Pablo 2026-12-08): 1 = suave (rechaza menos) .. 5 = estricta.
# Multiplica los cortes; 3 es lo de siempre. "medir" escribe ademas el veredicto de los 5 niveles (v1..v5).
FACTOR_NIVEL = {1: 0.7, 2: 0.85, 3: 1.0, 4: 1.1, 5: 1.2}
CARA_GRANDE = 200  # px de ancho de cara en la foto original para que cuente como sujeto principal


# ---------------------------------------------------------------- lectura
def _exif_orientacion_jpg(ruta):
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
    """Imagen BGR a resolucion completa (o la vista previa grande del RAW), en la orientacion que se ve."""
    if ruta.lower().endswith(EXTS_JPG):
        img = cv2.imdecode(np.fromfile(ruta, np.uint8), cv2.IMREAD_COLOR | cv2.IMREAD_IGNORE_ORIENTATION)
        if img is None:
            raise ValueError("no se pudo leer")
        Hs, Ws = img.shape[:2]
        giros = GIROS_EXIF.get(_exif_orientacion_jpg(ruta), 0)
    else:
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
                if img is None or max(img.shape[:2]) < 1500:
                    raise ValueError
            except Exception:
                img = cv2.cvtColor(r.postprocess(half_size=True, user_flip=0, output_bps=8), cv2.COLOR_RGB2BGR)
        if (img.shape[0] > img.shape[1]) != (Hs > Ws) and giros in (1, -1):
            img = np.ascontiguousarray(np.rot90(img, -giros))
    if orientacion in GIROS_LR:
        giros = GIROS_LR[orientacion]
    return np.ascontiguousarray(np.rot90(img, giros))


# ---------------------------------------------------------------- medidas
_YUNET = None


def _detector():
    global _YUNET
    if _YUNET is None:
        modelo = None
        for c in (os.path.join(AQUI, "modelos", "face_detection_yunet_2023mar.onnx"),
                  os.path.join(os.path.dirname(AQUI), "modelos", "face_detection_yunet_2023mar.onnx"),
                  os.path.join(os.path.expanduser("~"), "modelos", "face_detection_yunet_2023mar.onnx")):
            if os.path.exists(c):
                modelo = c
                break
        if not modelo:
            raise RuntimeError("no encuentro el modelo de caras face_detection_yunet_2023mar.onnx")
        _YUNET = cv2.FaceDetectorYN.create(modelo, "", (320, 320), 0.7)
    return _YUNET


def ruido(g):
    r = cv2.filter2D(g.astype(np.float32), -1, K_RUIDO)[1:-1, 1:-1]
    return float(np.sqrt(np.pi / 2) * np.mean(np.abs(r)) / 6)


def limpiar(g):
    s = ruido(g)
    return cv2.fastNlMeansDenoising(g, None, h=max(3, s * 2.0), templateWindowSize=5, searchWindowSize=15), s


def lapn(g):
    g = g.astype(np.float32)
    return float(cv2.Laplacian(g, cv2.CV_32F).var() / (g.std() + 2) ** 2 * 100)


def medir_cara(gris, caja):
    """Nitidez de una cara despues de limpiar el ruido, a escala de cara (64 y 128 px) y su relacion senal/ruido."""
    H, W = gris.shape
    x0, y0, x1, y1 = caja
    w, h = x1 - x0, y1 - y0
    c = gris[max(0, y0 - h // 10):min(H, y1 + h // 10), max(0, x0 - w // 10):min(W, x1 + w // 10)]
    if c.shape[1] > 512:
        c = cv2.resize(c, (512, round(512 * c.shape[0] / c.shape[1])), interpolation=cv2.INTER_AREA)
    hh, ww = c.shape
    fw = ww / 1.2
    c = c[int(hh * .2):int(hh * .8), int(ww * .2):int(ww * .8)]
    s = min(1, 256 / fw)
    if s < 1:
        c = cv2.resize(c, (round(c.shape[1] * s), round(c.shape[0] * s)), interpolation=cv2.INTER_AREA)
    d, sg = limpiar(c)
    out = {"snr": float(d.std()) / (sg + 0.5)}
    for A in (64, 128):
        x = cv2.resize(d, (A, max(8, round(A * d.shape[0] / d.shape[1]))), interpolation=cv2.INTER_AREA)
        out[f"dl{A}"] = lapn(x)
    return out


def medir_global(gris):
    """Nitidez de las zonas mas nitidas de la foto (tercera mejor de 48), a 768 px y sin ruido."""
    H, W = gris.shape
    g = cv2.resize(gris, (768, round(768 * H / W)), interpolation=cv2.INTER_AREA)
    d, _ = limpiar(g)
    d = d.astype(np.float32)
    gx, gy = cv2.Sobel(d, cv2.CV_32F, 1, 0), cv2.Sobel(d, cv2.CV_32F, 0, 1)
    gm = np.sqrt(gx ** 2 + gy ** 2)
    th, tw = d.shape[0] // 6, d.shape[1] // 8
    vals, centro = [], []
    for i in range(6):
        for j in range(8):
            c = d[i * th:(i + 1) * th, j * tw:(j + 1) * tw]
            medio = 1 <= i <= 4 and 2 <= j <= 5
            if c.std() < 6 or c.mean() < 15:
                if medio:
                    centro.append(0.0)
                continue
            m = gm[i * th:(i + 1) * th, j * tw:(j + 1) * tw]
            v = float(np.percentile(m, 99) / (np.percentile(c, 99) - np.percentile(c, 1) + 4))
            vals.append(v)
            if medio:
                centro.append(v)
    vals.sort()
    centro.sort()
    # g2: tercera mejor zona de toda la foto; gc: segunda mejor zona del centro (donde suele estar el sujeto)
    return (vals[-3] if len(vals) >= 3 else 0.0), centro[-2]


def quemado_borde(img):
    """Fraccion de la foto que ocupa la mancha quemada (blanco puro) mas grande que toca el borde de abajo
    o de los costados: una camisa o espalda quemada en primer plano."""
    H, W = img.shape[:2]
    a = cv2.resize(img, (384, max(8, round(384 * H / W))), interpolation=cv2.INTER_AREA)
    mk = cv2.morphologyEx((a.min(axis=2) >= 248).astype(np.uint8), cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8))
    n, _, st, _ = cv2.connectedComponentsWithStats(mk)
    h, w = mk.shape
    mejor = 0.0
    for i in range(1, n):
        x, y, bw, bh, area = st[i]
        if x == 0 or y + bh >= h or x + bw >= w:
            mejor = max(mejor, area / (w * h))
    return float(mejor)


def medidas(ruta, orientacion=""):
    img = leer(ruta, orientacion)
    if max(img.shape[:2]) > 6100:
        e = 6000 / max(img.shape[:2])
        img = cv2.resize(img, (round(img.shape[1] * e), round(img.shape[0] * e)), interpolation=cv2.INTER_AREA)
    H, W = img.shape[:2]
    gris = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    s = 1280 / max(H, W)
    chica = cv2.resize(img, (round(W * s), round(H * s)), interpolation=cv2.INTER_AREA)
    det = _detector()
    det.setInputSize((chica.shape[1], chica.shape[0]))
    _, f = det.detect(chica)
    # la escala de la cara se mide contra una foto de 6000 px (la de referencia), sea cual sea el archivo
    ref = 6000 / max(H, W)
    mayor, cara_centro, de_frente, mas_grande = None, False, False, None
    for r in (f if f is not None else []):
        x, y, w, h = [float(v) / s for v in r[:4]]
        # de frente o de perfil: distancia entre ojos / ancho de cara (de frente ~0.45, de perfil < 0.28)
        ojos = abs(float(r[6]) - float(r[4])) / max(float(r[2]), 1)
        if ojos >= 0.38 and w / W >= 0.05:
            de_frente = True
        if mas_grande is None or w / W > mas_grande[0]:
            mas_grande = (w / W, ojos)
        if w * ref < 100:
            continue
        cx, cy = (x + w / 2) / W, (y + h / 2) / H
        if w * ref >= 150 and 0.25 < cx < 0.75 and 0.12 < cy < 0.8:
            cara_centro = True
        if mayor is None or w > mayor[2]:
            mayor = (x, y, w, h)
    g2, gc = medir_global(gris)
    perfil = bool(mas_grande and mas_grande[0] >= 0.10 and mas_grande[1] < 0.28 and not de_frente)
    res = {"g2": g2, "gc": gc, "cara_centro": cara_centro, "perfil": perfil, "quemado": quemado_borde(img), "cara": None}
    if mayor:
        x, y, w, h = mayor
        if ref != 1:  # llevar todo a la escala de referencia para medir la cara igual que en la calibracion
            gris = cv2.resize(gris, (round(W * ref), round(H * ref)), interpolation=cv2.INTER_AREA if ref < 1 else cv2.INTER_CUBIC)
            x, y, w, h = x * ref, y * ref, w * ref, h * ref
        caja = [int(x), int(y), int(x + w), int(y + h)]
        res["cara"] = dict(medir_cara(gris, caja), ancho=round(w), caja=caja)
    return res


# ---------------------------------------------------------------- puntaje
def cargar_referencia():
    with open(os.path.join(AQUI, "referencia.json"), encoding="utf-8") as fh:
        return {k: np.array(v) for k, v in json.load(fh).items()}


def pct(ref, k, v):
    return float(np.searchsorted(ref[k], v) / len(ref[k]))


def puntaje(ref, m):
    pg = pct(ref, "g2", m["g2"])
    c = m.get("cara")
    if c and c["ancho"] >= CARA_GRANDE:
        pf = (pct(ref, "dl64", c["dl64"]) + pct(ref, "dl128", c["dl128"])) / 2
        ps = pct(ref, "snr", c["snr"])
        q = 0.45 * pf + 0.35 * pg + 0.2 * ps
    else:
        pf = None
        ps = pct(ref, "snr", c["snr"]) if c else 0.5
        q = 0.75 * pg + 0.25 * ps
    motivos = []
    if pf is not None and pf < 0.25:
        motivos.append("cara principal movida o desenfocada")
    if pg < 0.25:
        motivos.append("nada nitido en la foto")
    if ps < 0.2:
        motivos.append("oscura y con mucho ruido")
    if not motivos:
        motivos.append("poca nitidez en general")
    return q, "; ".join(motivos)


def veredicto(ref, m, q, motivo, f=1.0):
    """Puntaje general, y aparte el centro de la foto: sujeto de espaldas o movido en el medio con
    alguien nitido a un costado (la cara grande del costado subia el puntaje)."""
    v = "rechazar" if q < CORTE_RECHAZAR * f else ("dudosa" if q < CORTE_DUDOSA * f else "ok")
    if v == "rechazar" or "gc" not in ref:
        return v, motivo
    pc, pg = pct(ref, "gc", m["gc"]), pct(ref, "g2", m["g2"])
    if pc < 0.08 * f and pg < 0.25 * f and not m["cara_centro"]:
        return "rechazar", "centro de la foto movido o de espaldas; " + motivo
    if v == "ok" and pc < 0.15 * f and (pg < 0.25 * f or not m["cara_centro"]):
        return "dudosa", "centro de la foto blando; " + motivo
    # toma sin sujeto: cabeza grande de perfil o de espaldas en primer plano, nadie de frente
    quemado, perfil = m.get("quemado", 0) >= 0.05, m.get("perfil", False)
    if quemado and perfil:
        return "rechazar", "toma sin sujeto: primer plano de perfil/espaldas y quemado"
    if v == "ok" and (quemado or perfil):
        return "dudosa", "primer plano quemado" if quemado else "primer plano de perfil/espaldas, nadie de frente"
    return v, motivo


# ---------------------------------------------------------------- programa
def _uno(item):
    num, ruta, orient = item
    try:
        return num, medidas(ruta, orient), None
    except Exception as e:  # una foto ilegible no frena el resto
        return num, None, str(e)


def _procesos():
    return max(1, min(12, (os.cpu_count() or 4) - 2))


def correr(items):
    if len(items) <= 4:
        return [_uno(i) for i in items]
    from multiprocessing import Pool
    with Pool(_procesos()) as p:
        return list(p.imap(_uno, items, chunksize=2))


def main():
    modo = sys.argv[1]
    if modo == "medir":
        items = []
        with open(sys.argv[2], encoding="utf-8") as fh:
            for linea in fh:
                partes = linea.rstrip("\r\n").split("\t")
                if len(partes) >= 2:
                    items.append((partes[0], partes[1], partes[2] if len(partes) > 2 else ""))
        ref = cargar_referencia()
        with open(sys.argv[3], "w", encoding="utf-8") as out:
            out.write("numero\tveredicto\tpuntaje\tmotivo\tv1\tv2\tv3\tv4\tv5\n")
            for num, m, err in correr(items):
                if m is None:
                    out.write(f"{num}\terror\t\t{err}\n")
                    continue
                q, motivo = puntaje(ref, m)
                v, motivo = veredicto(ref, m, q, motivo)
                niveles = "\t".join(veredicto(ref, m, q, "", FACTOR_NIVEL[n])[0] for n in range(1, 6))
                out.write(f"{num}\t{v}\t{q:.3f}\t{motivo or '-'}\t{niveles}\n")
        print("OK")
    elif modo in ("calibrar", "tabla"):
        import glob
        rutas = sorted(glob.glob(os.path.join(sys.argv[2], "*.JPG")) + glob.glob(os.path.join(sys.argv[2], "*.jpg")))
        rutas = sorted(set(rutas))
        res = correr([(r, r, "") for r in rutas])
        if modo == "tabla":
            json.dump({n: m for n, m, e in res if m}, open(sys.argv[3], "w"))
        else:
            caras = [m["cara"] for _, m, _ in res if m and m["cara"]]
            ref = {"g2": sorted(m["g2"] for _, m, _ in res if m), "gc": sorted(m["gc"] for _, m, _ in res if m)}
            for k in ("dl64", "dl128", "snr"):
                ref[k] = sorted(c[k] for c in caras)
            # 400 cuantiles por medida alcanzan y no publican medidas foto por foto
            ref = {k: [float(np.quantile(v, q)) for q in np.linspace(0, 1, 401)] for k, v in ref.items()}
            json.dump(ref, open(sys.argv[3], "w"))
        print(len(res), "fotos")


if __name__ == "__main__":
    main()
