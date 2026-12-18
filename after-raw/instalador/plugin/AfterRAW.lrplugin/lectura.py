"""Lectura de los RAW de a un archivo por vez.

Pablo, 2026-12-12 (Cintia y Alex, 1203 fotos en un disco externo USB): "Calculando la edicion" tardaba
1:45 cada 60 fotos. Con 8 procesos leyendo a la vez, el disco saltaba de un archivo a otro y leia a
14 MB/s (ocupado 1400 %) con los procesos casi parados. Leyendo de a un archivo entero por vez el disco
lee seguido, y los procesos hacen la cuenta en paralelo con el archivo ya en memoria.
"""
import io

_CANDADO = None


def candado():
    import multiprocessing
    return multiprocessing.Lock()


def iniciar(c):
    """Inicializador de cada proceso del Pool: el candado compartido para leer de a uno."""
    global _CANDADO
    _CANDADO = c


def abrir(ruta):
    """El archivo entero en memoria (BytesIO, sirve para rawpy.imread). Tambien anda con acentos en la ruta."""
    if _CANDADO is None:
        with open(ruta, "rb") as fh:
            return io.BytesIO(fh.read())
    with _CANDADO:
        with open(ruta, "rb") as fh:
            datos = fh.read()
    return io.BytesIO(datos)


# ---------------------------------------------------------------- vista previa sin LibRaw
# 2026-12-16: un colega con una Nikon Z5II (salio en 2025) no podia tildar "Editar": el rawpy del plugin
# (LibRaw 0.22) no abre esos NEF (y ninguna version abre todavia los HE/HE* "alta eficiencia"), asi que
# no salia ninguna edicion. Casi todos los RAW (NEF, ARW, CR2, DNG, ORF...) son TIFF por dentro y guardan
# una vista previa JPEG grande: con esa se sigue trabajando como con un JPG.


def _ifds_tiff(datos):
    """Recorre las IFD de un TIFF (IFD0, las siguientes y las SubIFD): lista de {tag: (tipo, cantidad, valor/offset)}."""
    import struct
    if datos[:2] == b"II":
        e = "<"
    elif datos[:2] == b"MM":
        e = ">"
    else:
        return []
    tam = {1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8, 13: 4}

    def leer_valores(tipo, n, campo):
        t = tam.get(tipo, 1) * n
        crudo = campo if t <= 4 else datos[struct.unpack(e + "I", campo)[0]:][:t]
        if tipo == 3:
            return list(struct.unpack(e + "%dH" % n, crudo[:2 * n]))
        if tipo in (4, 13):
            return list(struct.unpack(e + "%dI" % n, crudo[:4 * n]))
        return []

    ifds, pendientes, vistas = [], [struct.unpack(e + "I", datos[4:8])[0]], set()
    while pendientes and len(ifds) < 32:
        off = pendientes.pop(0)
        if not off or off in vistas or off + 2 > len(datos):
            continue
        vistas.add(off)
        n = struct.unpack(e + "H", datos[off:off + 2])[0]
        ifd = {}
        for i in range(min(n, 500)):
            p = off + 2 + 12 * i
            if p + 12 > len(datos):
                break
            tag, tipo, cuantos = struct.unpack(e + "HHI", datos[p:p + 8])
            try:
                ifd[tag] = leer_valores(tipo, cuantos, datos[p + 8:p + 12])
            except Exception:
                pass
        ifds.append(ifd)
        pendientes += ifd.get(0x014A, [])  # SubIFDs
        sig = off + 2 + 12 * n
        if sig + 4 <= len(datos):
            pendientes.append(struct.unpack(e + "I", datos[sig:sig + 4])[0])
    return ifds


def vista_previa(ruta):
    """La vista previa JPEG mas grande que guarda el RAW, sin LibRaw: (bytes del JPEG, orientacion EXIF 1-8,
    (ancho, alto) del RAW o None). Error si no tiene ninguna."""
    with open(ruta, "rb") as fh:
        datos = fh.read()
    ifds = _ifds_tiff(datos)
    orientacion = (ifds[0].get(0x0112) or [1])[0] if ifds else 1
    candidatos, tam_raw = [], None
    for ifd in ifds:
        ancho, alto = (ifd.get(0x0100) or [0])[0], (ifd.get(0x0101) or [0])[0]
        comp = (ifd.get(0x0103) or [0])[0]
        if 0x0201 in ifd and 0x0202 in ifd:  # JPEGInterchangeFormat / Length
            candidatos.append((ifd[0x0201][0], ifd[0x0202][0]))
        elif comp in (6, 7) and 0x0111 in ifd and 0x0117 in ifd and len(ifd[0x0111]) == 1:
            candidatos.append((ifd[0x0111][0], ifd[0x0117][0]))  # JPEG en una sola tira (si es el sensor no decodifica)
        if comp not in (6, 7) and ancho * alto > (tam_raw[0] * tam_raw[1] if tam_raw else 0) and (ifd.get(0x0102) or [8])[0] > 8:
            tam_raw = (ancho, alto)  # mas de 8 bits por canal: el sensor
    jpgs = [datos[o:o + n] for o, n in candidatos if n > 1000 and datos[o:o + 2] == b"\xff\xd8"]
    if not jpgs:  # ultimo recurso: el JPEG mas largo que aparezca en el archivo
        i = datos.find(b"\xff\xd8\xff")
        while i >= 0:
            fin = datos.find(b"\xff\xd9", i)
            if fin < 0:
                break
            jpgs.append(datos[i:fin + 2])
            i = datos.find(b"\xff\xd8\xff", fin)
    import cv2
    import numpy as np
    mejor, area = None, 0
    for j in sorted(jpgs, key=len, reverse=True)[:4]:
        img = cv2.imdecode(np.frombuffer(j, np.uint8), cv2.IMREAD_REDUCED_COLOR_8)
        if img is not None and img.shape[0] * img.shape[1] > area:
            mejor, area = j, img.shape[0] * img.shape[1]
    if mejor is None:
        raise ValueError("el RAW no tiene vista previa JPEG")
    return mejor, int(orientacion) if orientacion in range(1, 9) else 1, tam_raw


def imagen_previa(ruta):
    """(imagen BGR como se guardo, sin girar; giros EXIF->vueltas antihorario; (ancho, alto) del RAW o None)."""
    import cv2
    import numpy as np
    j, ori, tam = vista_previa(ruta)
    img = cv2.imdecode(np.frombuffer(j, np.uint8), cv2.IMREAD_COLOR | cv2.IMREAD_IGNORE_ORIENTATION)
    if img is None:
        raise ValueError("no se pudo leer la vista previa del RAW")
    return img, {1: 0, 3: 2, 6: -1, 8: 1}.get(ori, 0), tam
