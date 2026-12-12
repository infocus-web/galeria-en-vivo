"""Aprende de las fotos que edito el usuario. Lo usa el plugin: Extras de plugin > Aprender de este evento.

Uso:
  python aprender.py agregar  <carpeta> <lista.tsv>   suma (o actualiza) las fotos de un evento
  python aprender.py entrenar <carpeta> <evento> [--base janos4|graicard]
  python aprender.py volver   <carpeta>               vuelve al modelo anterior
  python aprender.py olvidar  <carpeta> <evento>      saca un evento y vuelve a entrenar

<carpeta>  donde queda lo aprendido: eventos/<evento>.csv (datos de cada foto + sus ajustes finales),
           modelo.pkl, modelo_anterior.pkl y resumen.txt
lista.tsv  encabezado + una foto por linea: evento, clave, ruta, captura, WhiteBalance, los ajustes
           finales que el usuario dejo en Lightroom (vacio si no estan) y Grayscale (true = blanco y negro)

Para cada ajuste se queda con lo que menos le erra en fotos que no vio (validacion por eventos):
el modelo de fabrica, el de fabrica corrido hacia el estilo del usuario, un valor fijo suyo o un
modelo propio (este ultimo solo con 2 eventos o mas: con uno solo no se puede medir con justicia).
"""
import argparse
import datetime
import os
import pickle
import re
import sys

import predecir  # noqa: F401  (lanzado desde Lightroom: arregla donde buscar los paquetes)
import numpy as np
import pandas as pd
from aplicar import PERFILES, cargar_fabrica, extraer, fabrica_crudo, limitar, matriz, predecir_perfil

WB = ["Temperature", "Tint", "Exposure2012"]
TONO = ["Contrast2012", "Highlights2012", "Shadows2012", "Whites2012", "Blacks2012"]
AJUSTES = WB + TONO
META = ["clave", "evento", "archivo", "captura", "agregado", "WhiteBalance"]
NOMBRES = {"Temperature": ("Temperatura", " K", 0), "Tint": ("Tinte", "", 1),
           "Exposure2012": ("Exposición", " EV", 2), "Contrast2012": ("Contraste", "", 0),
           "Highlights2012": ("Altas luces", "", 0), "Shadows2012": ("Sombras", "", 0),
           "Whites2012": ("Blancos", "", 0), "Blacks2012": ("Negros", "", 0)}
TIPOS = {"fabrica": "de fábrica", "corrimiento": "de fábrica, corrido a tu estilo",
         "fijo": "valor fijo tuyo", "modelo": "modelo propio", "nada": "no lo toca"}
MIN_FOTOS = 40     # con menos no se puede medir nada
MIN_MODELO = 200   # fotos (y 2 eventos o mas) para que un modelo propio pueda competir
VENTAJA = 0.95     # el modelo propio tiene que errarle al menos 5% menos que la opcion simple


def modelo():
    # se importa aca y no arriba: los procesos que leen los RAW cargan este archivo y no lo necesitan
    from sklearn.ensemble import HistGradientBoostingRegressor
    return HistGradientBoostingRegressor(max_iter=300, learning_rate=0.05, max_leaf_nodes=15,
                                         min_samples_leaf=20, l2_regularization=1.0, random_state=0)


def a_interno(nombre, y):
    # la temperatura se trabaja en "mired" (1e6/K), que es mas pareja para el color
    return 1e6 / y if nombre == "Temperature" else y


def num(v, dec):
    return f"{v:.{dec}f}".replace(".", ",")


def limpiar(df):
    """Lightroom marca "sin valor" con -999999 (por ejemplo, fotos en una version de proceso vieja)."""
    for c in AJUSTES:
        if c in df:
            df[c] = pd.to_numeric(df[c], errors="coerce")
            df.loc[df[c].abs() >= 99999, c] = np.nan
    # balance en el tope de la barra: es un efecto buscado, no una correccion de color
    if "Temperature" in df:
        df.loc[(df["Temperature"] <= 2000) | (df["Temperature"] >= 50000), "Temperature"] = np.nan
    if "Tint" in df:
        df.loc[df["Tint"].abs() >= 150, "Tint"] = np.nan
    return df


def archivo_evento(evento):
    limpio = re.sub(r'[<>:"/\\|?*\x00-\x1f]', "_", evento).strip(" .")
    return (limpio or "evento") + ".csv"


def leer_csv(ruta):
    return pd.read_csv(ruta, dtype={"clave": str, "evento": str, "archivo": str, "WhiteBalance": str},
                       encoding="utf-8")


def guardar_csv(df, ruta):
    tmp = ruta + ".tmp"
    df.to_csv(tmp, index=False, float_format="%.6g", encoding="utf-8")
    os.replace(tmp, ruta)


def guardar_pickle(obj, ruta):
    tmp = ruta + ".tmp"
    with open(tmp, "wb") as fh:
        pickle.dump(obj, fh)
    os.replace(tmp, ruta)


def cargar_modelo(carpeta):
    ruta = os.path.join(carpeta, "modelo.pkl") if carpeta else None
    if not ruta or not os.path.exists(ruta):
        return None
    with open(ruta, "rb") as fh:
        return pickle.load(fh)


def leer_eventos(carpeta):
    d = os.path.join(carpeta, "eventos")
    partes = [leer_csv(os.path.join(d, a)) for a in sorted(os.listdir(d)) if a.endswith(".csv")] \
        if os.path.isdir(d) else []
    partes = [p for p in partes if len(p)]
    return preparar_ejemplos(pd.concat(partes, ignore_index=True) if partes else None)


def preparar_ejemplos(df):
    """Limpia los ejemplos guardados antes de entrenar (sirve para la carpeta y para el servidor)."""
    if df is None or not len(df):
        return pd.DataFrame(columns=META + AJUSTES)
    # la misma foto aprendida dos veces (en eventos con distinto nombre): vale la ultima
    df = df.sort_values("agregado").drop_duplicates("clave", keep="last")
    # balance de blancos en Automatico: Lightroom a veces le erra, asi que esa temperatura no es
    # "lo que el usuario eligio". De esas fotos se aprende la exposicion y el tono, no el color.
    limpiar(df)
    auto = df["WhiteBalance"].astype(str).str.lower() == "auto"
    df.loc[auto, ["Temperature", "Tint"]] = np.nan
    return df.sort_values(["evento", "captura"]).reset_index(drop=True)


# ---------------------------------------------------------------- prediccion con lo aprendido

def aplicar_modelo(A, X, M):
    """Ajustes {nombre: array} para las fotos X con un modelo aprendido A (M: el de fabrica)."""
    crudo = fabrica_crudo(X, M)
    base = PERFILES[A["base"]]
    Xa = matriz(X, A["columnas"])
    pred = {}
    for nombre in AJUSTES:
        p = A["params"][nombre]
        if p["tipo"] == "fabrica":
            if nombre in WB:
                pred[nombre] = crudo[nombre] + base["corr"][nombre]
            elif base["base"][nombre] is not None:
                pred[nombre] = np.full(len(X), float(base["base"][nombre]))
        elif p["tipo"] == "corrimiento":
            pred[nombre] = a_interno(nombre, a_interno(nombre, crudo[nombre]) + p["valor"])
        elif p["tipo"] == "fijo":
            pred[nombre] = np.full(len(X), float(p["valor"]))
        elif p["tipo"] == "modelo":
            pred[nombre] = a_interno(nombre, p["modelo"].predict(Xa))
    return limitar(pred)


def predecir_aprendido(X, M, carpeta):
    """Lo usa aplicar.predecir con el perfil "aprendido". None si todavia no aprendio nada."""
    A = cargar_modelo(carpeta)
    return aplicar_modelo(A, X, M) if A else None


# ---------------------------------------------------------------- agregar fotos de un evento

def leer_lista(ruta):
    return pd.read_csv(ruta, sep="\t", dtype=str, keep_default_na=False, encoding="utf-8-sig")


def filtrar_lista(L):
    """Deja solo las fotos que sirven de ejemplo. Devuelve (fotos, cuantas se descartaron por no editadas)."""
    L = L.copy()
    L["captura"] = pd.to_numeric(L["captura"], errors="coerce")
    limpiar(L)
    # sin ajustes de tono ni balance de blancos propio: la foto no se edito, no sirve de ejemplo.
    # Las de blanco y negro tampoco: ahi la temperatura no significa nada.
    sin_editar = (L[["Exposure2012"] + TONO].fillna(0).abs().sum(axis=1) == 0) & (L["WhiteBalance"] != "Custom")
    if "Grayscale" in L:
        sin_editar |= L["Grayscale"].astype(str).str.lower().isin(["true", "1"])
    return L[~sin_editar].drop_duplicates("clave", keep="last"), int(sin_editar.sum())


def agregar(carpeta, lista):
    L = leer_lista(lista)
    if L.empty:
        print("RESULTADO\t0\t0\t0\t0")
        return
    evento = L["evento"].iloc[0]
    L, n_sin_editar = filtrar_lista(L)

    os.makedirs(os.path.join(carpeta, "eventos"), exist_ok=True)
    ruta_ev = os.path.join(carpeta, "eventos", archivo_evento(evento))
    previo = leer_csv(ruta_ev) if os.path.exists(ruta_ev) else pd.DataFrame(columns=META + AJUSTES)
    ahora = datetime.datetime.now().isoformat(timespec="seconds")

    # fotos que ya estaban: solo se actualizan sus ajustes finales (los datos del RAW no cambian)
    ya = L[L["clave"].isin(set(previo["clave"]))].set_index("clave")
    if len(ya):
        previo = previo.set_index("clave")
        previo.loc[ya.index, AJUSTES + ["WhiteBalance"]] = ya[AJUSTES + ["WhiteBalance"]]
        previo.loc[ya.index, "agregado"] = ahora
        previo = previo.reset_index()

    nuevas = L[~L["clave"].isin(set(previo["clave"]))]
    datos = dict(extraer(list(nuevas["ruta"]))) if len(nuevas) else {}
    filas = []
    for _, fila in nuevas.iterrows():
        f = datos.get(fila["ruta"])
        if f is None:
            continue
        filas.append({"clave": fila["clave"], "evento": evento, "archivo": f["archivo"],
                      "captura": fila["captura"], "agregado": ahora, "WhiteBalance": fila["WhiteBalance"],
                      **{c: fila[c] for c in AJUSTES}, **{k: v for k, v in f.items() if k != "archivo"}})
    df = pd.concat([d for d in (previo, pd.DataFrame(filas)) if len(d)], ignore_index=True) \
        if len(previo) or filas else previo
    if len(df):
        guardar_csv(df, ruta_ev)
    print(f"RESULTADO\t{len(filas)}\t{len(ya)}\t{len(nuevas) - len(filas)}\t{n_sin_editar}")


# ---------------------------------------------------------------- entrenar

def particiones(grupos):
    from sklearn.model_selection import GroupKFold
    n = len(np.unique(grupos))
    return list(GroupKFold(n_splits=min(5, n)).split(grupos, groups=grupos)) if n >= 2 else []


def error(nombre, real, pred):
    lo, hi = {"Temperature": (2000, 50000), "Tint": (-150, 150), "Exposure2012": (-5, 5)}.get(nombre, (-100, 100))
    return float(np.mean(np.abs(np.clip(pred, lo, hi) - real)))


def elegir(nombre, y, X, fab, grupos, base, modelo_ok):
    """Prueba cada opcion con fotos que no vio y devuelve (eleccion, errores por opcion)."""
    partes = particiones(grupos)
    errores = {}
    if nombre in WB:
        errores["fabrica"] = error(nombre, y, fab + base["corr"][nombre])
        pred = np.empty_like(y)
        for tr, te in partes:
            corr = np.median(a_interno(nombre, y[tr]) - a_interno(nombre, fab[tr]))
            pred[te] = a_interno(nombre, a_interno(nombre, fab[te]) + corr)
        errores["corrimiento"] = error(nombre, y, pred)
    else:
        if base["base"][nombre] is not None:
            errores["fabrica"] = error(nombre, y, np.full_like(y, base["base"][nombre]))
        pred = np.empty_like(y)
        for tr, te in partes:
            pred[te] = np.median(y[tr])
        errores["fijo"] = error(nombre, y, pred)
    simple = min(errores, key=errores.get)
    if modelo_ok:
        pred = np.empty_like(y)
        for tr, te in partes:
            m = modelo().fit(X.iloc[tr], a_interno(nombre, y[tr]))
            pred[te] = a_interno(nombre, m.predict(X.iloc[te]))
        errores["modelo"] = error(nombre, y, pred)
        if errores["modelo"] < errores[simple] * VENTAJA:
            return "modelo", errores
    return simple, errores


def entrenar(carpeta, evento=None, base_nombre="janos4"):
    anterior = cargar_modelo(carpeta)
    A, texto = entrenar_df(leer_eventos(carpeta), anterior, evento, base_nombre)
    if A is None:
        escribir_resumen(carpeta, texto)
        print("MODELO\tno")
        return
    if anterior:
        os.replace(os.path.join(carpeta, "modelo.pkl"), os.path.join(carpeta, "modelo_anterior.pkl"))
    guardar_pickle(A, os.path.join(carpeta, "modelo.pkl"))
    escribir_resumen(carpeta, texto)
    print("MODELO\tsi")


def pocas_fotos(n):
    return (f"Todavía no alcanza para aprender: hay {n} fotos editadas guardadas y hacen falta "
            f"al menos {MIN_FOTOS}.\nMientras tanto edita con el perfil de fábrica.")


def entrenar_df(df, anterior=None, evento=None, base_nombre="janos4", M=None):
    """Entrena con los ejemplos (ya pasados por preparar_ejemplos). No guarda nada.
    Devuelve (modelo, resumen); modelo es None si todavia no hay fotos suficientes."""
    M = M or cargar_fabrica()
    base_nombre = base_nombre or (anterior or {}).get("base") or "janos4"
    base = PERFILES[base_nombre]
    eventos = sorted(df["evento"].unique()) if len(df) else []

    if len(df) < MIN_FOTOS:
        return None, pocas_fotos(len(df))

    columnas = M["columnas"]
    X = matriz(df, columnas)
    crudo = fabrica_crudo(X, M)
    if len(eventos) >= 2:
        grupos = pd.factorize(df["evento"])[0]
    else:  # un solo evento: bloques de fotos seguidas (las rafagas no se copian entre prueba y entrenamiento)
        grupos = np.arange(len(df)) // min(50, max(10, len(df) // 5))

    # cuanto le erraba al evento nuevo lo que se usaba antes (es la medida mas honesta: no lo habia visto)
    antes = None
    if evento and (anterior is None or evento not in anterior.get("eventos", [])):
        sel = (df["evento"] == evento).values
        if sel.sum():
            Xe = X[sel]
            pred = aplicar_modelo(anterior, Xe, M) if anterior else predecir_perfil(Xe, M, base_nombre)
            antes = {}
            for n in pred:
                hay = df.loc[sel, n].notna().values
                if hay.any():
                    antes[n] = error(n, df.loc[sel, n].values[hay].astype(float), pred[n][hay])

    params = {}
    for nombre in AJUSTES:
        ok = df[nombre].notna().values
        y = df.loc[ok, nombre].values.astype(float)
        if ok.sum() < MIN_FOTOS:
            tipo = "fabrica" if nombre in WB or base["base"][nombre] is not None else "nada"
            params[nombre] = {"tipo": tipo, "errores": {}, "fotos": int(ok.sum())}
            continue
        modelo_ok = len(eventos) >= 2 and ok.sum() >= MIN_MODELO
        tipo, errores = elegir(nombre, y, X[ok], crudo[nombre][ok] if nombre in WB else None,
                               grupos[ok], base, modelo_ok)
        p = {"tipo": tipo, "errores": errores, "fotos": int(ok.sum())}
        if tipo == "corrimiento":
            p["valor"] = float(np.median(a_interno(nombre, y) - a_interno(nombre, crudo[nombre][ok])))
        elif tipo == "fijo":
            p["valor"] = float(np.median(y))
        elif tipo == "modelo":
            p["modelo"] = modelo().fit(X[ok], a_interno(nombre, y))
        params[nombre] = p

    A = {"version": 1, "base": base_nombre, "columnas": columnas, "params": params, "eventos": eventos,
         "fotos": len(df), "fecha": datetime.datetime.now().isoformat(timespec="minutes")}
    A["resumen"] = resumen(A, df, evento, antes)
    return A, A["resumen"]


def resumen(A, df, evento, antes):
    ev = A["eventos"]
    lineas = [f"Aprendió de {A['fotos']} fotos de {len(ev)} evento{'s' if len(ev) != 1 else ''} "
              f"(actualizado el {A['fecha'].replace('T', ' ')})."]
    if evento and evento in ev:
        lineas.append(f'Último: "{evento}", {int((df["evento"] == evento).sum())} fotos.')
    if antes:
        lineas += ["", f'Antes de aprender "{evento}", el plugin le erraba en promedio:',
                   "  " + ", ".join(f"{NOMBRES[n][0]} {num(antes[n], NOMBRES[n][2])}{NOMBRES[n][1]}"
                                    for n in WB if n in antes)]
    lineas += ["", "Lo que usa ahora para cada ajuste (error promedio en fotos que no vio):"]
    for n in AJUSTES:
        p = A["params"][n]
        nombre, unidad, dec = NOMBRES[n]
        if not p["errores"]:
            lineas.append(f"  {nombre}: {TIPOS[p['tipo']]} (pocas fotos con este ajuste para medir)")
            continue
        texto = f"  {nombre}: {TIPOS[p['tipo']]}, ±{num(p['errores'][p['tipo']], dec)}{unidad}"
        if p["tipo"] != "fabrica" and "fabrica" in p["errores"]:
            texto += f" (de fábrica: ±{num(p['errores']['fabrica'], dec)}{unidad})"
        lineas.append(texto)
    if len(ev) < 2:
        lineas += ["", "Con un solo evento solo puede correr los valores de fábrica hacia tu estilo. "
                       "Desde el segundo evento puede armar su propio modelo."]
    return "\n".join(lineas)


def escribir_resumen(carpeta, texto):
    os.makedirs(carpeta, exist_ok=True)
    with open(os.path.join(carpeta, "resumen.txt"), "w", encoding="utf-8", newline="\n") as fh:
        fh.write(texto + "\n")


# ---------------------------------------------------------------- volver / olvidar

VOLVIO = ("Volvió al modelo anterior. Si aprendés otro evento, se vuelven a usar todas "
          "las fotos guardadas (para sacar un evento, usá Olvidar).\n\n")


def volver(carpeta):
    actual, anterior = os.path.join(carpeta, "modelo.pkl"), os.path.join(carpeta, "modelo_anterior.pkl")
    if not os.path.exists(anterior):
        print("No hay un modelo anterior.", file=sys.stderr)
        sys.exit(2)
    tmp = actual + ".cambio"
    os.replace(actual, tmp)
    os.replace(anterior, actual)
    os.replace(tmp, anterior)
    escribir_resumen(carpeta, VOLVIO + cargar_modelo(carpeta)["resumen"])
    print("MODELO\tsi")


def olvidar(carpeta, evento):
    ruta = os.path.join(carpeta, "eventos", archivo_evento(evento))
    if os.path.exists(ruta):
        os.remove(ruta)
    anterior = cargar_modelo(carpeta)
    if len(leer_eventos(carpeta)) < MIN_FOTOS:
        for a in ("modelo.pkl", "modelo_anterior.pkl"):
            if os.path.exists(os.path.join(carpeta, a)):
                os.remove(os.path.join(carpeta, a))
    entrenar(carpeta, None, anterior["base"] if anterior else "janos4")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("accion", choices=["agregar", "entrenar", "volver", "olvidar"])
    ap.add_argument("carpeta")
    ap.add_argument("dato", nargs="?", help="agregar: lista.tsv; entrenar/olvidar: nombre del evento")
    ap.add_argument("--base", default="janos4", choices=PERFILES)
    a = ap.parse_args()
    import remoto
    if remoto.config():  # modo servidor: lo aprendido vive en el servidor (ver remoto.py)
        try:
            {"agregar": lambda: remoto.agregar(a.carpeta, a.dato),
             "entrenar": lambda: remoto.entrenar(a.carpeta, a.dato, a.base),
             "volver": lambda: remoto.volver(a.carpeta),
             "olvidar": lambda: remoto.olvidar(a.carpeta, a.dato)}[a.accion]()
        except remoto.Problema as e:
            print(f"ERROR	{e}")
            sys.exit(3)
        return
    if a.accion == "agregar":
        agregar(a.carpeta, a.dato)
    elif a.accion == "entrenar":
        entrenar(a.carpeta, a.dato, a.base)
    elif a.accion == "volver":
        volver(a.carpeta)
    else:
        olvidar(a.carpeta, a.dato)


if __name__ == "__main__":
    main()
