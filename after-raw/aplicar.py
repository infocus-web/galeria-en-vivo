"""Edita una carpeta de RAW "como Aftershoot": escribe un .xmp al lado de cada foto con
Temperatura, Tinte y Exposicion predichos, mas el tono base del perfil elegido.
Lightroom lee esos .xmp al IMPORTAR la carpeta. Despues se aplica el preset de siempre
(por ejemplo "Ajuste Quinceanera"), que no toca estos valores.

Uso:  python aplicar.py <carpeta_con_RAW> [--perfil janos4|graicard] [--forzar]
  --forzar  sobreescribe los .xmp que ya existan (por defecto se saltean)
"""
import argparse
import os
import pickle
import sys
import uuid
from multiprocessing import Pool

import numpy as np
import pandas as pd

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

AQUI = os.path.dirname(os.path.abspath(__file__))

# Tono base de cada perfil (medido en los catalogos editados por Aftershoot) y
# corrimiento de WB/exposicion respecto de Graicard, que es con lo que se entreno el modelo.
# janos4: medido sobre las 45 fotos JANOS con el modelo actual (con caras); si se reentrena, volver a medirlo.
# 2026-12-07: Pablo quiere las caras mas luminosas. Su correccion de DSC00672 (quinceañera de noche con LED):
# Contraste +4 -> +20, Blancos -33 -> +47, Negros -34 -> -23 (Iluminaciones y Sombras igual). Antes: 4/-69/47/-33/-34.
PERFILES = {
    "janos4": {"base": {"Contrast2012": 20, "Highlights2012": -69, "Shadows2012": 47, "Whites2012": 47, "Blacks2012": -23},
               "corr": {"Temperature": -110, "Tint": 10.5, "Exposure2012": 0.0}},
    "graicard": {"base": {"Contrast2012": 23, "Highlights2012": None, "Shadows2012": None, "Whites2012": -60, "Blacks2012": None},
                 "corr": {"Temperature": 0, "Tint": 0, "Exposure2012": 0}},
}

XMP = """<x:xmpmeta xmlns:x="adobe:ns:meta/" x:xmptk="lightroom-sin-aftershoot">
 <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description rdf:about=""
    xmlns:crs="http://ns.adobe.com/camera-raw-settings/1.0/"
    xmlns:xmp="http://ns.adobe.com/xap/1.0/"
   crs:Version="17.0"
   crs:ProcessVersion="15.4"
   crs:WhiteBalance="Custom"
{atributos}
   crs:HasSettings="True"
   crs:HasCrop="False"
   crs:AlreadyApplied="False"
   crs:RawFileName="{raw}"
   xmp:CreatorTool="lightroom-sin-aftershoot {id}"/>
 </rdf:RDF>
</x:xmpmeta>
"""


def fmt(nombre, v):
    if nombre == "Exposure2012":
        return f"{v:+.2f}"
    if nombre == "Temperature":
        return f"{int(round(v))}"
    return f"{int(round(v)):+d}"


LIMITES = {"Temperature": (2000, 50000), "Tint": (-150, 150), "Exposure2012": (-5, 5)}


def limitar(pred):
    """Deja cada ajuste dentro de lo que acepta Lightroom (el tono va de -100 a 100)."""
    return {k: np.clip(v, *LIMITES.get(k, (-100, 100))) for k, v in pred.items()}


PROCESOS_MAX = 8  # cada proceso abre un RAW entero (~1 GB con 60 MP): con mas se llena la memoria


def extraer(rutas, procesos=None):
    """Caracteristicas de cada RAW: lista de (ruta, {dato: valor}). Los que no se leen no aparecen."""
    from caracteristicas import _seguro  # aca y no arriba: el servidor no lee RAW (no tiene rawpy)
    with Pool(procesos or max(1, min(len(rutas), (os.cpu_count() or 2) - 2, PROCESOS_MAX))) as pool:
        return [(r, f) for r, f in zip(rutas, pool.imap(_seguro, rutas, chunksize=2)) if f]


def cargar_fabrica():
    """El modelo que viene con el plugin (aprendido de Aftershoot)."""
    with open(os.path.join(AQUI, "modelos", "modelo.pkl"), "rb") as fh:
        return pickle.load(fh)


def matriz(X, columnas):
    X = X.copy()
    for c in columnas:
        if c not in X:
            X[c] = 0.0
    return X[columnas]


def fabrica_crudo(X, M):
    """Temperatura (K), Tinte y Exposicion del modelo de fabrica, sin el corrimiento del perfil."""
    pred = {}
    for nombre, m in M["modelos"].items():
        y = m.predict(matriz(X, M["columnas"]))
        pred[nombre] = 1e6 / y if nombre == "Temperature" else y
    return pred


# 2026-12-08: balance de blancos mas cerca del de la camara. Dos correcciones de Pablo (boda 22-11, luz de dia interior):
#   JPH07459: el plugin le dio 3680 K, la camara 4050 K ("Como se tomo"), el la dejo en 4100 K.
#   DSC08758: el plugin le daba 5009 K, la camara ~4940 K, a el le gusto el Automatico de Lightroom: 4850 K.
# (Un primer intento, calentar todo 22 mired, quedo bien en la primera y se paso mucho en la segunda: 5620 K.)
# Cuando el modelo y la camara estan cerca (hasta 30 mired, ~ +-450 K a 4000 K) se usa la de la camara; si
# discrepan mucho (70 mired o mas, p. ej. LED naranja de noche, donde la camara deja todo naranja) manda el
# modelo, y en el medio se mezcla. Todo en mired (1e6/K): es lo que se ve igual en luz calida o fria.
CAMARA_PLENO, CAMARA_NADA = 30, 70  # mired
CAMARA_A_LR = 1e6 / 3900 - 1e6 / 4050  # la cuenta de camara_k (McCamy) da algo mas frio que Lightroom: ~9.5 mired


def hacia_camara(temp_k, camara_k):
    """Acerca la temperatura del modelo al balance de la camara cuando no discrepan mucho (ver arriba)."""
    m = 1e6 / np.asarray(temp_k, dtype=float)
    cam = 1e6 / np.asarray(camara_k, dtype=float) - CAMARA_A_LR
    d = cam - m
    peso = np.clip((CAMARA_NADA - np.abs(d)) / (CAMARA_NADA - CAMARA_PLENO), 0, 1)
    peso = np.where(np.isfinite(d), peso, 0.0)  # sin dato de la camara (JPG, RAW raro): queda el modelo
    return 1e6 / (m + peso * np.nan_to_num(d))


def predecir_perfil(X, M, nombre_perfil):
    """Ajustes de fabrica para un perfil (janos4 o graicard): {ajuste: array}."""
    perfil = PERFILES[nombre_perfil]
    pred = {k: v + perfil["corr"][k] for k, v in fabrica_crudo(X, M).items()}
    if nombre_perfil == "janos4" and "Temperature" in pred and "camara_k" in X:
        pred["Temperature"] = hacia_camara(pred["Temperature"], X["camara_k"].to_numpy())
    for k, v in perfil["base"].items():
        if v is not None:
            pred[k] = np.full(len(X), float(v))
    return limitar(pred)


def predecir(rutas, nombre_perfil="janos4", procesos=None, aprendido=None):
    """Ajustes para cada RAW: lista de (ruta, {ajuste: valor}) en el mismo orden que `rutas`.
    Los archivos que no se pueden leer (JPG, RAW roto) no aparecen en la salida.
    nombre_perfil "aprendido": usa lo aprendido de las ediciones del usuario (carpeta `aprendido`);
    si todavia no aprendio nada, usa janos4."""
    pares = extraer(rutas, procesos)
    if not pares:
        return []
    X = pd.DataFrame([f for _, f in pares])
    M = cargar_fabrica()
    pred = None
    if nombre_perfil == "aprendido":
        from aprender import predecir_aprendido
        pred = predecir_aprendido(X, M, aprendido)
        nombre_perfil = "janos4"
    if pred is None:
        pred = predecir_perfil(X, M, nombre_perfil)
    return [(ruta, {k: float(v[i]) for k, v in pred.items()}) for i, (ruta, _) in enumerate(pares)]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("carpeta")
    ap.add_argument("--perfil", default="janos4", choices=PERFILES)
    ap.add_argument("--forzar", action="store_true")
    a = ap.parse_args()

    from caracteristicas import EXTS
    raws = sorted(os.path.join(a.carpeta, f) for f in os.listdir(a.carpeta) if f.lower().endswith(EXTS))
    pendientes = [r for r in raws if a.forzar or not os.path.exists(os.path.splitext(r)[0] + ".xmp")]
    print(f"{len(raws)} RAW, {len(raws) - len(pendientes)} ya tienen .xmp (se saltean), {len(pendientes)} a procesar")
    if not pendientes:
        return
    filas = []
    for raw, vals in predecir(pendientes, a.perfil):
        attrs = "\n".join(f'   crs:{k}="{fmt(k, v)}"' for k, v in vals.items())
        with open(os.path.splitext(raw)[0] + ".xmp", "w", encoding="utf-8") as fh:
            fh.write(XMP.format(atributos=attrs, raw=os.path.basename(raw), id=uuid.uuid4().hex[:8]))
        filas.append({"archivo": os.path.splitext(os.path.basename(raw))[0], **{k: round(float(v), 2) for k, v in vals.items()}})
    pd.DataFrame(filas).to_csv(os.path.join(a.carpeta, "_ajustes_predichos.csv"), index=False)
    print(f"listo: {len(filas)} .xmp escritos (perfil {a.perfil}). Detalle en _ajustes_predichos.csv")


if __name__ == "__main__":
    main()
