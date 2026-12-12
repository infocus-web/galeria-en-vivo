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
