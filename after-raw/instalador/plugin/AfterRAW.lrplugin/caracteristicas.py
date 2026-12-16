"""Extrae de cada RAW los datos que usa el modelo (brillo, color de la escena, WB de la camara).

Uso:  python caracteristicas.py <carpeta_con_RAW> <salida.csv> [procesos]
"""
import csv
import os
import sys
from multiprocessing import Pool

import numpy as np

try:
    import rawpy
except ImportError:  # sin rawpy igual se pueden leer los JPG
    rawpy = None

EXTS = (".arw", ".nef", ".cr2", ".cr3", ".dng", ".raf", ".orf", ".rw2")
EXTS_JPG = (".jpg", ".jpeg")
PCTS = [1, 5, 10, 25, 50, 75, 90, 95, 99, 99.9]
_CASCADA = None


def _detectar_caras(R, G, B, k, flip=0):
    """Caras frontales (x, y, w, h) en la grilla de R/G/B (orientacion del sensor).
    flip: orientacion guardada por la camara (LibRaw: 3 = 180, 5 = 90 antihorario, 6 = 90 horario).
    La deteccion se hace con la foto derecha y las coordenadas se devuelven al sensor."""
    import cv2
    global _CASCADA
    if _CASCADA is None:
        _CASCADA = cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_frontalface_default.xml")
    lum = 0.2126 * R * k[0] + 0.7152 * G + 0.0722 * B * k[2]
    lum = lum / max(np.percentile(lum, 99), 1e-6) * 0.9
    gris = (np.clip(lum, 0, 1) ** (1 / 2.2) * 255).astype(np.uint8)
    H, W = gris.shape
    vueltas = {5: 1, 6: -1, 3: 2}.get(int(flip), 0)  # giros de 90 grados antihorario
    gris = np.ascontiguousarray(np.rot90(gris, vueltas))
    gris = cv2.equalizeHist(gris)
    lado = min(gris.shape)
    caras = _CASCADA.detectMultiScale(gris, scaleFactor=1.08, minNeighbors=6,
                                      minSize=(max(20, lado // 40),) * 2, maxSize=(lado // 2,) * 2)
    salida = []
    for x, y, w, h in (caras if len(caras) else []):
        x, y, w, h = int(x), int(y), int(w), int(h)
        if vueltas == 1:      # rotado[i, j] = orig[j, W-1-i]
            salida.append((W - y - h, x, h, w))
        elif vueltas == -1:   # rotado[i, j] = orig[H-1-j, i]
            salida.append((y, H - x - w, h, w))
        elif vueltas == 2:
            salida.append((W - x - w, H - y - h, w, h))
        else:
            salida.append((x, y, w, h))
    return salida


def _bloques(x, f):
    h, w = (x.shape[0] // f) * f, (x.shape[1] // f) * f
    return x[:h, :w].reshape(h // f, f, w // f, f).mean(axis=(1, 3))


def caracteristicas(path):
    if path.lower().endswith(EXTS_JPG):
        return caracteristicas_jpg(path)
    # rutas con acentos/enes: LibRaw en Windows no siempre las abre por nombre, se le pasa el archivo abierto
    import lectura  # de a un archivo por vez: en un disco USB, 8 procesos leyendo a la vez lo frenan (ver lectura.py)
    try:
        if rawpy is None:
            raise ValueError("falta rawpy")
        with rawpy.imread(lectura.abrir(path)) as r:
            raw = r.raw_image_visible.astype(np.float32)
            cols = r.raw_colors_visible
            bl = np.array(r.black_level_per_channel, dtype=np.float32)
            wl = float(r.white_level)
            cam_wb = np.array(r.camera_whitebalance[:3], dtype=np.float64)
            day_wb = np.array(r.daylight_whitebalance[:3], dtype=np.float64)
            flip = r.sizes.flip
            xyz_a_cam = np.array(r.rgb_xyz_matrix[:3, :3], dtype=np.float64)
    except Exception as e:
        # camara que este LibRaw no conoce (Nikon Z5II, NEF HE/HE*...): la vista previa JPEG del RAW, como un JPG
        try:
            return caracteristicas_previa(path)
        except Exception:
            raise e

    h, w = raw.shape[0] // 2 * 2, raw.shape[1] // 2 * 2
    planos = {0: [], 1: [], 2: []}
    for dy in (0, 1):
        for dx in (0, 1):
            c = int(cols[dy, dx])
            p = np.maximum((raw[dy:h:2, dx:w:2] - bl[c]) / (wl - bl[c]), 1e-6)
            planos[1 if c == 3 else c].append(p)
    R, B = planos[0][0], planos[2][0]
    G = sum(planos[1]) / len(planos[1])
    clip = np.maximum(np.maximum(R, G), B) >= 0.98
    # caras: se buscan a mitad de resolucion (1/4 del original) y se pasan a la grilla de 1/8
    R2, G2, B2 = _bloques(R, 2), _bloques(G, 2), _bloques(B, 2)
    f = _desde_planos(path, R2, G2, B2, _bloques(clip.astype(np.float32), 4), cam_wb, day_wb, flip)
    if f is not None:
        f["camara_k"] = temperatura_camara(cam_wb, xyz_a_cam)
    return f


def temperatura_camara(cam_wb, xyz_a_cam):
    """Temperatura (K) del balance "Como se tomo" de la camara, aproximada (McCamy). No la usa el modelo:
    la usa aplicar.py para acercar el balance al de la camara. NaN si no se puede calcular."""
    try:
        neutro = 1 / cam_wb
        xyz = np.linalg.solve(xyz_a_cam, neutro / neutro[1])
        x, y = xyz[0] / xyz.sum(), xyz[1] / xyz.sum()
        n = (x - 0.3320) / (0.1858 - y)
        k = 449 * n ** 3 + 3525 * n ** 2 + 6823.3 * n + 5520.33
        return float(k) if 1500 < k < 20000 else float("nan")
    except Exception:
        return float("nan")


def _desde_planos(path, R2, G2, B2, clip, cam_wb, day_wb, flip=0):
    """Los datos que usa el modelo, a partir de los colores del sensor (sin WB, lineales, 1 = saturado)
    a 1/4 de resolucion (R2, G2, B2) y la fraccion de pixeles saturados a 1/8 (clip)."""
    # vista "como la camara": WB de la camara aplicado
    k = cam_wb / cam_wb[1] if cam_wb[1] > 0 else np.ones(3)
    caras = [(x // 2, y // 2, w // 2, h // 2) for x, y, w, h in _detectar_caras(R2, G2, B2, k, flip)]
    R, G, B = _bloques(R2, 2), _bloques(G2, 2), _bloques(B2, 2)
    h_, w_ = min(R.shape[0], clip.shape[0]), min(R.shape[1], clip.shape[1])
    R, G, B, clip = R[:h_, :w_], G[:h_, :w_], B[:h_, :w_], clip[:h_, :w_]
    Rw, Bw = R * k[0], B * k[2]
    lum = np.clip(0.2126 * Rw + 0.7152 * G + 0.0722 * Bw, 1e-6, None)
    l2 = np.log2(lum)

    f = {"archivo": os.path.splitext(os.path.basename(path))[0]}
    for p, v in zip(PCTS, np.percentile(l2, PCTS)):
        f[f"lum_p{p}"] = float(v)
    f["lum_media"] = float(l2.mean())
    hh, ww = l2.shape
    centro = l2[hh // 4: 3 * hh // 4, ww // 4: 3 * ww // 4]
    f["lum_centro_p50"] = float(np.median(centro))
    f["lum_centro_p90"] = float(np.percentile(centro, 90))
    f["clip_frac"] = float((clip > 0.5).mean())
    # caras: brillo y color de la piel (centro de la cara, sin pelo ni fondo)
    f["caras_n"] = len(caras)
    zonas = []
    for x, y, w, h in caras:
        zx, zy = x + w // 5, y + h // 4
        zona = (slice(zy, max(zy + 1, y + 3 * h // 4)), slice(zx, max(zx + 1, x + 4 * w // 5)))
        if l2[zona].size >= 4:
            # filtro de piel (con el WB de la camara): mas roja que verde, menos azul que verde
            g_ = G[zona].mean() + 1e-9
            rr, bb = R[zona].mean() * k[0] / g_, B[zona].mean() * k[2] / g_
            if 1.05 < rr < 2.6 and bb < 0.98 and np.median(l2[zona]) > np.percentile(l2, 10):
                zonas.append((w * h, zona))
    f["caras_n"] = len(zonas)
    if zonas:
        zonas.sort(key=lambda z: -z[0])
        area, zona = zonas[0]
        f["cara_lum"] = float(np.median(l2[zona]))
        f["cara_lum_p90"] = float(np.percentile(l2[zona], 90))
        f["cara_rg"] = float(np.log(R[zona].mean() / G[zona].mean()))
        f["cara_bg"] = float(np.log(B[zona].mean() / G[zona].mean()))
        f["cara_tam"] = float(area / l2.size)
        f["caras_lum_media"] = float(np.mean([np.median(l2[z]) for _, z in zonas]))
    else:
        for c in ("cara_lum", "cara_lum_p90", "cara_rg", "cara_bg", "cara_tam", "caras_lum_media"):
            f[c] = float("nan")
    # donde esta la luz: mediana de brillo en una grilla 4x4
    for gy in range(4):
        for gx in range(4):
            celda = l2[gy * hh // 4:(gy + 1) * hh // 4, gx * ww // 4:(gx + 1) * ww // 4]
            f[f"grilla_{gy}{gx}"] = float(np.median(celda))
    # distribucion de colores (sin WB) en los medios tonos
    okc = (clip < 0.01) & (l2 > np.percentile(l2, 20))
    if okc.sum() > 50:
        crg = np.log((R[okc] + 1e-6) / (G[okc] + 1e-6))
        cbg = np.log((B[okc] + 1e-6) / (G[okc] + 1e-6))
        for p in (10, 50, 90):
            f[f"color_rg_p{p}"] = float(np.percentile(crg, p))
            f[f"color_bg_p{p}"] = float(np.percentile(cbg, p))
    else:
        for p in (10, 50, 90):
            f[f"color_rg_p{p}"] = f[f"color_bg_p{p}"] = 0.0

    def ratios(mask, nombre):
        if mask.sum() < 50:
            mask = np.ones_like(mask, dtype=bool)
        r_, g_, b_ = R[mask].mean() + 1e-9, G[mask].mean() + 1e-9, B[mask].mean() + 1e-9
        f[f"{nombre}_rg"] = float(np.log(r_ / g_))
        f[f"{nombre}_bg"] = float(np.log(b_ / g_))

    ok = clip < 0.01
    medios = ok & (l2 > np.percentile(l2, 20)) & (l2 < np.percentile(l2, 95))
    ratios(medios, "gris")
    ratios(ok & (l2 >= np.percentile(l2[ok], 97) if ok.any() else ok), "blanco")
    ratios(ok & (l2 <= np.percentile(l2, 30)), "sombra")
    f["cam_rg"] = float(np.log(cam_wb[0] / cam_wb[1])) if cam_wb[1] > 0 else 0.0
    f["cam_bg"] = float(np.log(cam_wb[2] / cam_wb[1])) if cam_wb[1] > 0 else 0.0
    f["dia_rg"] = float(np.log(day_wb[0] / day_wb[1])) if day_wb[1] > 0 else 0.0
    f["dia_bg"] = float(np.log(day_wb[2] / day_wb[1])) if day_wb[1] > 0 else 0.0
    return f


# JPG de camara: el modelo aprendio de RAW, asi que el JPG se lleva a los colores que tendria el RAW.
# Curva medida en 171 fotos Sony (RAW contra el JPEG que la camara guarda adentro): para cada valor del
# JPG (0-255), log2 del RAW con el WB de la camara, por canal. Ver calibracion_jpg/ (pares.py, curva.py, acuerdo.py).
_JPG_X = [4, 12, 20, 28, 36, 44, 52, 60, 68, 76, 84, 92, 100, 108, 116, 124, 132, 140, 148, 156, 164, 172,
          180, 188, 196, 204, 212, 220, 228, 236, 244, 252]
_JPG_LOG2 = [
    [-8.431, -7.515, -6.786, -6.345, -5.965, -5.651, -5.386, -5.135, -4.896, -4.702, -4.515, -4.353, -4.194, -4.053,
     -3.904, -3.740, -3.584, -3.429, -3.270, -3.118, -2.970, -2.824, -2.672, -2.511, -2.361, -2.198, -2.002, -1.822,
     -1.621, -1.357, -0.972, -0.326],
    [-8.275, -7.411, -6.750, -6.266, -5.906, -5.577, -5.301, -5.034, -4.802, -4.606, -4.419, -4.259, -4.109, -3.955,
     -3.796, -3.638, -3.473, -3.318, -3.172, -3.028, -2.879, -2.737, -2.590, -2.443, -2.279, -2.090, -1.910, -1.710,
     -1.503, -1.259, -0.881, -0.191],
    [-8.007, -7.352, -6.766, -6.331, -5.927, -5.539, -5.242, -4.984, -4.757, -4.561, -4.363, -4.194, -4.041, -3.887,
     -3.755, -3.592, -3.439, -3.281, -3.132, -3.002, -2.858, -2.717, -2.567, -2.421, -2.252, -2.087, -1.900, -1.705,
     -1.482, -1.201, -0.847, -0.207],
]
# El JPG ya trae el WB de la camara aplicado y no dice cual fue: se usa el tipico de los RAW de entrenamiento
# (mediana de cam_rg/cam_bg y dia_rg/dia_bg de Milena). Por eso en JPG la Temperatura/Tinte no se predicen.
_JPG_CAM_WB = np.exp([0.787, 0.0, 0.441])
_JPG_DIA_WB = np.exp([0.983, 0.0, 0.298])
_JPG_LADO = 1500  # lado largo de la grilla de 1/4 (como un RAW de 24 MP)


def _planos_jpg(rgb):
    """RGB de 8 bits (alto x ancho x 3) a lo que daria el sensor: R2, G2, B2 (sin WB, lineales) y saturados a 1/2."""
    k = _JPG_CAM_WB / _JPG_CAM_WB[1]
    planos = [2.0 ** np.interp(rgb[..., c].astype(np.float32), _JPG_X, _JPG_LOG2[c]) / k[c] for c in range(3)]
    clip = (rgb.max(axis=2) >= 250).astype(np.float32)
    return planos[0], planos[1], planos[2], _bloques(clip, 2)


def caracteristicas_jpg(path):
    from PIL import Image, ImageOps
    with Image.open(path) as im:
        im.draft("RGB", (_JPG_LADO, _JPG_LADO))  # decodifica ya achicado (mucho mas rapido)
        im = ImageOps.exif_transpose(im.convert("RGB"))  # derecha: las caras se buscan sin girar
        return _caracteristicas_pil(path, im)


def caracteristicas_previa(path):
    """Un RAW que LibRaw no abre, desde su vista previa JPEG (la orientacion sale del TIFF del RAW)."""
    import io
    from PIL import Image
    import lectura
    j, ori, _ = lectura.vista_previa(path)
    with Image.open(io.BytesIO(j)) as im:
        im.draft("RGB", (_JPG_LADO, _JPG_LADO))
        im = im.convert("RGB")
        giro = {3: Image.Transpose.ROTATE_180, 6: Image.Transpose.ROTATE_270, 8: Image.Transpose.ROTATE_90}.get(ori)
        if giro is not None:
            im = im.transpose(giro)
        return _caracteristicas_pil(path, im)


def _caracteristicas_pil(path, im):
    from PIL import Image
    escala = _JPG_LADO / max(im.size)
    if escala < 1:
        im = im.resize((round(im.width * escala), round(im.height * escala)), Image.BILINEAR)
    rgb = np.asarray(im)
    R2, G2, B2, clip = _planos_jpg(rgb)
    return _desde_planos(path, R2, G2, B2, clip, _JPG_CAM_WB, _JPG_DIA_WB, 0)


def _seguro(path):
    try:
        return caracteristicas(path)
    except Exception as e:  # un archivo roto no frena todo
        print(f"ERROR {path}: {e}", file=sys.stderr)
        return None


def procesar(carpeta, salida, procesos=None):
    archivos = sorted(os.path.join(carpeta, a) for a in os.listdir(carpeta) if a.lower().endswith(EXTS))
    with Pool(procesos or max(1, (os.cpu_count() or 2) - 2)) as pool:
        filas = [f for f in pool.imap(_seguro, archivos, chunksize=4) if f]
    with open(salida, "w", newline="", encoding="utf-8") as fh:
        wr = csv.DictWriter(fh, fieldnames=list(filas[0].keys()))
        wr.writeheader()
        wr.writerows(filas)
    return len(filas), len(archivos)


if __name__ == "__main__":
    n, total = procesar(sys.argv[1], sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else None)
    print(f"listo: {n} de {total} RAW -> {sys.argv[2]}")
