"""Donde guarda el servidor lo de cada usuario: sus fotos de ejemplo, sus modelos y su licencia.

Postgres (Supabase) en produccion; una carpeta para probar en la PC sin base de datos.
Las dos clases tienen los mismos metodos; app.py no sabe cual esta usando.
"""
import datetime
import json
import os
import pickle
import re

import numpy as np
import pandas as pd

DIAS_PRUEBA = int(os.environ.get("DIAS_PRUEBA", "7"))
MAX_EQUIPOS = int(os.environ.get("MAX_EQUIPOS", "2"))
COLUMNAS_META = ["clave", "evento", "archivo", "captura", "agregado", "WhiteBalance"]


def _ahora():
    return datetime.datetime.now(datetime.timezone.utc)


def _numeros(d):
    """dict con valores numericos (None/NaN fuera) para guardar como JSON."""
    return {k: float(v) for k, v in (d or {}).items()
            if v is not None and not (isinstance(v, float) and np.isnan(v))}


def _armar_df(filas):
    """filas: dicts con META + 'ajustes' + 'datos' -> DataFrame plano como el de las carpetas."""
    if not filas:
        return pd.DataFrame(columns=COLUMNAS_META)
    meta = pd.DataFrame([{c: f.get(c) for c in COLUMNAS_META} for f in filas])
    aj = pd.DataFrame([f["ajustes"] for f in filas])
    da = pd.DataFrame([f["datos"] for f in filas])
    da = da[[c for c in da.columns if c not in meta.columns and c not in aj.columns]]
    df = pd.concat([meta, aj, da], axis=1)
    df["captura"] = pd.to_numeric(df["captura"], errors="coerce")
    return df


def licencia_vigente(lic):
    if not lic or lic["estado"] not in ("prueba", "activa"):
        return False
    vence = lic.get("vence")
    return vence is None or vence > _ahora()


# ---------------------------------------------------------------- carpeta (solo pruebas)

class Carpeta:
    def __init__(self, base):
        self.base = base

    def _dir(self, uid):
        d = os.path.join(self.base, re.sub(r"[^A-Za-z0-9_.@-]", "_", uid))
        os.makedirs(d, exist_ok=True)
        return d

    def _leer(self, uid, nombre, defecto):
        ruta = os.path.join(self._dir(uid), nombre)
        if not os.path.exists(ruta):
            return defecto
        with open(ruta, "rb") as fh:
            return pickle.load(fh)

    def _escribir(self, uid, nombre, obj):
        ruta = os.path.join(self._dir(uid), nombre)
        if obj is None:
            if os.path.exists(ruta):
                os.remove(ruta)
            return
        with open(ruta + ".tmp", "wb") as fh:
            pickle.dump(obj, fh)
        os.replace(ruta + ".tmp", ruta)

    def licencia(self, uid):
        lic = self._leer(uid, "licencia.pkl", None)
        if lic is None:
            lic = {"estado": "prueba", "vence": _ahora() + datetime.timedelta(days=DIAS_PRUEBA), "creado": _ahora()}
            self._escribir(uid, "licencia.pkl", lic)
        return lic

    def poner_licencia(self, uid, estado, vence):  # para las pruebas
        self._escribir(uid, "licencia.pkl", {"estado": estado, "vence": vence})

    def claves_con_datos(self, uid, claves):
        ej = self._leer(uid, "ejemplos.pkl", {})
        return {c for c in claves if c in ej}

    def guardar_ejemplos(self, uid, filas):
        """filas con 'datos' = None: la foto ya estaba, solo se actualizan evento y ajustes."""
        ej = self._leer(uid, "ejemplos.pkl", {})
        ahora = _ahora().isoformat(timespec="seconds")
        nuevas = actualizadas = 0
        for f in filas:
            previo = ej.get(f["clave"])
            if f["datos"] is None and previo is None:
                continue
            nuevo = dict(f, agregado=ahora, ajustes=_numeros(f["ajustes"]))
            if f["datos"] is None:
                nuevo["datos"] = previo["datos"]
                actualizadas += 1
            else:
                nuevo["datos"] = _numeros(f["datos"])
                nuevas += 1
            ej[f["clave"]] = nuevo
        self._escribir(uid, "ejemplos.pkl", ej)
        return nuevas, actualizadas

    def ejemplos(self, uid):
        return _armar_df(list(self._leer(uid, "ejemplos.pkl", {}).values()))

    def ejemplos_para_exportar(self, uid):
        return [{"clave": f["clave"], "evento": f["evento"], "captura": f.get("captura"),
                 "WhiteBalance": f.get("WhiteBalance"), "ajustes": f["ajustes"], "datos": f["datos"]}
                for f in self._leer(uid, "ejemplos.pkl", {}).values()]

    def eventos(self, uid):
        cuenta = {}
        for f in self._leer(uid, "ejemplos.pkl", {}).values():
            cuenta[f["evento"]] = cuenta.get(f["evento"], 0) + 1
        return sorted(cuenta.items())

    def olvidar(self, uid, evento):
        ej = self._leer(uid, "ejemplos.pkl", {})
        quedan = {k: v for k, v in ej.items() if v["evento"] != evento}
        self._escribir(uid, "ejemplos.pkl", quedan)
        return len(ej) - len(quedan)

    def modelo(self, uid, cual="actual"):
        return self._leer(uid, f"modelo_{cual}.pkl", None)

    def guardar_modelo(self, uid, A):
        self._escribir(uid, "modelo_anterior.pkl", self.modelo(uid))
        self._escribir(uid, "modelo_actual.pkl", A)

    def cambiar_modelos(self, uid):
        actual, anterior = self.modelo(uid), self.modelo(uid, "anterior")
        if anterior is None:
            return False
        self._escribir(uid, "modelo_actual.pkl", anterior)
        self._escribir(uid, "modelo_anterior.pkl", actual)
        return True

    def hay_anterior(self, uid):
        return os.path.exists(os.path.join(self._dir(uid), "modelo_anterior.pkl"))

    def borrar_modelos(self, uid):
        self._escribir(uid, "modelo_actual.pkl", None)
        self._escribir(uid, "modelo_anterior.pkl", None)

    # estilos compartidos (en la carpeta, todos en un solo archivo)
    def _estilos(self):
        ruta = os.path.join(self.base, "estilos.pkl")
        if not os.path.exists(ruta):
            return {}
        with open(ruta, "rb") as fh:
            return pickle.load(fh)

    def _guardar_estilos(self, todos):
        os.makedirs(self.base, exist_ok=True)
        ruta = os.path.join(self.base, "estilos.pkl")
        with open(ruta + ".tmp", "wb") as fh:
            pickle.dump(todos, fh)
        os.replace(ruta + ".tmp", ruta)

    def publicar_estilo(self, uid, nombre, autor, descripcion, A):
        import uuid
        todos = self._estilos()
        previo = next((e for e in todos.values() if e["user_id"] == uid), None)
        eid = previo["id"] if previo else str(uuid.uuid4())
        todos[eid] = {"id": eid, "user_id": uid, "nombre": nombre, "autor": autor, "descripcion": descripcion,
                      "fotos": int(A["fotos"]), "eventos": len(A["eventos"]), "publicado": True,
                      "usos": previo["usos"] if previo else 0, "actualizado": _ahora(), "modelo": A}
        self._guardar_estilos(todos)
        return eid

    def despublicar_estilo(self, uid):
        todos = self._estilos()
        n = 0
        for e in todos.values():
            if e["user_id"] == uid and e["publicado"]:
                e["publicado"] = False
                n += 1
        self._guardar_estilos(todos)
        return n > 0

    def estilos(self, uid):
        lista = [e for e in self._estilos().values() if e["publicado"]]
        lista.sort(key=lambda e: e["actualizado"], reverse=True)
        return [{k: e[k] for k in ("id", "nombre", "autor", "descripcion", "fotos", "eventos", "usos")}
                | {"mio": e["user_id"] == uid} for e in lista]

    def modelo_estilo(self, eid):
        e = self._estilos().get(eid)
        return e["modelo"] if e and e["publicado"] else None


# ---------------------------------------------------------------- Postgres (Supabase)

    # ------------------------------------------------ computadoras (equipos) de cada cuenta
    def equipos(self, uid):
        return self._leer(uid, "equipos.json", [])

    def usar_equipo(self, uid, equipo, nombre):
        """True si esta computadora puede usar la cuenta (la registra si hay lugar)."""
        todos = self.equipos(uid)
        ahora = _ahora().isoformat()
        for e in todos:
            if e["equipo"] == equipo:
                e["visto"] = ahora
                if nombre:
                    e["nombre"] = nombre
                self._escribir(uid, "equipos.json", todos)
                return True
        if len(todos) >= MAX_EQUIPOS:
            return False
        todos.append({"equipo": equipo, "nombre": nombre or "Computadora", "creado": ahora, "visto": ahora})
        self._escribir(uid, "equipos.json", todos)
        return True

    def liberar_equipo(self, uid, equipo):
        todos = self.equipos(uid)
        quedan = [e for e in todos if e["equipo"] != equipo]
        self._escribir(uid, "equipos.json", quedan)
        return len(quedan) < len(todos)


    def prueba_repetida(self, uid, clave):
        """True si esta clave (ej. equipo:<id>) ya dio una prueba gratis a otra cuenta; si no, la anota."""
        ruta = os.path.join(self.base, "pruebas_usadas.json")
        try:
            with open(ruta, encoding="utf-8") as fh:
                todas = json.load(fh)
        except (OSError, ValueError):
            todas = {}
        if clave not in todas:
            todas[clave] = uid
            os.makedirs(self.base, exist_ok=True)
            with open(ruta, "w", encoding="utf-8") as fh:
                json.dump(todas, fh)
        return todas[clave] != uid


class Postgres:
    def __init__(self, url):
        import psycopg  # solo en el servidor
        self.psycopg = psycopg
        self.url = url

    def _con(self):
        # prepare_threshold=None: funciona tambien con el pooler de Supabase (modo transaccion)
        return self.psycopg.connect(self.url, prepare_threshold=None, connect_timeout=15)

    def licencia(self, uid):
        with self._con() as con:
            fila = con.execute("select estado, vence, creado from licencias where user_id = %s", (uid,)).fetchone()
            if fila is None:
                fila = con.execute(
                    """insert into licencias (user_id, estado, vence) values (%s, 'prueba', now() + %s)
                       on conflict (user_id) do update set user_id = excluded.user_id
                       returning estado, vence, creado""",
                    (uid, datetime.timedelta(days=DIAS_PRUEBA))).fetchone()
        return {"estado": fila[0], "vence": fila[1], "creado": fila[2]}

    def claves_con_datos(self, uid, claves):
        if not claves:
            return set()
        with self._con() as con:
            filas = con.execute("select clave from ejemplos where user_id = %s and clave = any(%s)",
                                (uid, list(claves))).fetchall()
        return {f[0] for f in filas}

    def guardar_ejemplos(self, uid, filas):
        from psycopg.types.json import Jsonb
        nuevas = [f for f in filas if f["datos"] is not None]
        viejas = [f for f in filas if f["datos"] is None]
        with self._con() as con:
            with con.cursor() as cur:
                if nuevas:
                    cur.executemany(
                        """insert into ejemplos (user_id, clave, evento, archivo, captura, white_balance,
                                                 agregado, ajustes, datos)
                           values (%s, %s, %s, %s, %s, %s, now(), %s, %s)
                           on conflict (user_id, clave) do update set evento = excluded.evento,
                               archivo = excluded.archivo, captura = excluded.captura,
                               white_balance = excluded.white_balance, agregado = now(),
                               ajustes = excluded.ajustes, datos = excluded.datos""",
                        [(uid, f["clave"], f["evento"], f.get("archivo"), f.get("captura"), f.get("WhiteBalance"),
                          Jsonb(_numeros(f["ajustes"])), Jsonb(_numeros(f["datos"]))) for f in nuevas])
                actualizadas = 0
                for f in viejas:
                    cur.execute(
                        """update ejemplos set evento = %s, white_balance = %s, captura = coalesce(%s, captura),
                               agregado = now(), ajustes = %s
                           where user_id = %s and clave = %s""",
                        (f["evento"], f.get("WhiteBalance"), f.get("captura"), Jsonb(_numeros(f["ajustes"])),
                         uid, f["clave"]))
                    actualizadas += cur.rowcount
        return len(nuevas), actualizadas

    def ejemplos(self, uid):
        with self._con() as con:
            filas = con.execute(
                """select clave, evento, archivo, captura, agregado, white_balance, ajustes, datos
                   from ejemplos where user_id = %s""", (uid,)).fetchall()
        return _armar_df([{"clave": f[0], "evento": f[1], "archivo": f[2], "captura": f[3],
                           "agregado": f[4].isoformat(timespec="seconds"), "WhiteBalance": f[5],
                           "ajustes": f[6], "datos": f[7]} for f in filas])

    def ejemplos_para_exportar(self, uid):
        """Lo que va en el archivo de perfil: sin ruta del archivo ni fecha de carga."""
        with self._con() as con:
            filas = con.execute(
                """select clave, evento, captura, white_balance, ajustes, datos
                   from ejemplos where user_id = %s order by evento, clave""", (uid,)).fetchall()
        return [{"clave": f[0], "evento": f[1], "captura": f[2], "WhiteBalance": f[3],
                 "ajustes": f[4], "datos": f[5]} for f in filas]

    def eventos(self, uid):
        with self._con() as con:
            return [tuple(f) for f in con.execute(
                "select evento, count(*) from ejemplos where user_id = %s group by evento order by evento",
                (uid,)).fetchall()]

    def olvidar(self, uid, evento):
        with self._con() as con:
            return con.execute("delete from ejemplos where user_id = %s and evento = %s", (uid, evento)).rowcount

    def modelo(self, uid, cual="actual"):
        with self._con() as con:
            fila = con.execute("select pickle from modelos where user_id = %s and cual = %s",
                               (uid, cual)).fetchone()
        # el pickle lo escribio este mismo servidor (la tabla no es accesible desde afuera)
        return pickle.loads(fila[0]) if fila else None

    def guardar_modelo(self, uid, A):
        with self._con() as con:
            con.execute("delete from modelos where user_id = %s and cual = 'anterior'", (uid,))
            con.execute("update modelos set cual = 'anterior' where user_id = %s and cual = 'actual'", (uid,))
            con.execute("""insert into modelos (user_id, cual, eventos, fotos, resumen, pickle)
                           values (%s, 'actual', %s, %s, %s, %s)""",
                        (uid, list(A["eventos"]), int(A["fotos"]), A["resumen"], pickle.dumps(A)))

    def cambiar_modelos(self, uid):
        with self._con() as con:
            n = con.execute("select count(*) from modelos where user_id = %s", (uid,)).fetchone()[0]
            if n < 2:
                return False
            # la clave primaria se verifica al final de la transaccion: se pueden intercambiar
            con.execute("""update modelos set cual = case cual when 'actual' then 'anterior' else 'actual' end
                           where user_id = %s""", (uid,))
        return True

    def hay_anterior(self, uid):
        with self._con() as con:
            return con.execute("select 1 from modelos where user_id = %s and cual = 'anterior'",
                               (uid,)).fetchone() is not None

    def borrar_modelos(self, uid):
        with self._con() as con:
            con.execute("delete from modelos where user_id = %s", (uid,))

    def publicar_estilo(self, uid, nombre, autor, descripcion, A):
        with self._con() as con:
            fila = con.execute(
                """insert into estilos (user_id, nombre, autor, descripcion, fotos, eventos, publicado, pickle)
                   values (%s, %s, %s, %s, %s, %s, true, %s)
                   on conflict (user_id) do update set nombre = excluded.nombre, autor = excluded.autor,
                       descripcion = excluded.descripcion, fotos = excluded.fotos, eventos = excluded.eventos,
                       publicado = true, pickle = excluded.pickle, actualizado = now()
                   returning id""",
                (uid, nombre, autor, descripcion, int(A["fotos"]), len(A["eventos"]), pickle.dumps(A))).fetchone()
        return str(fila[0])

    def despublicar_estilo(self, uid):
        with self._con() as con:
            return con.execute("update estilos set publicado = false where user_id = %s and publicado",
                               (uid,)).rowcount > 0

    def estilos(self, uid):
        with self._con() as con:
            filas = con.execute(
                """select id, nombre, autor, descripcion, fotos, eventos, usos, user_id = %s
                   from estilos where publicado order by actualizado desc limit 500""", (uid,)).fetchall()
        return [{"id": str(f[0]), "nombre": f[1], "autor": f[2], "descripcion": f[3], "fotos": f[4],
                 "eventos": f[5], "usos": f[6], "mio": f[7]} for f in filas]

    def modelo_estilo(self, eid):
        with self._con() as con:
            fila = con.execute("select pickle from estilos where id = %s and publicado", (eid,)).fetchone()
            if fila:
                con.execute("update estilos set usos = usos + 1 where id = %s", (eid,))
        # el pickle lo escribio este mismo servidor (copia del modelo del autor)
        return pickle.loads(fila[0]) if fila else None


    # ------------------------------------------------ computadoras (equipos) de cada cuenta
    def equipos(self, uid):
        with self._con() as con:
            filas = con.execute("select equipo, nombre, creado, visto from editor_equipos where user_id = %s order by creado",
                                (uid,)).fetchall()
        return [{"equipo": f[0], "nombre": f[1], "creado": f[2].isoformat(), "visto": f[3].isoformat()} for f in filas]

    def usar_equipo(self, uid, equipo, nombre):
        with self._con() as con:
            fila = con.execute(
                "update editor_equipos set visto = now(), nombre = coalesce(%s, nombre) where user_id = %s and equipo = %s returning 1",
                (nombre, uid, equipo)).fetchone()
            if fila:
                return True
            # un candado por cuenta para que dos computadoras nuevas a la vez no pasen el limite
            con.execute("select pg_advisory_xact_lock(hashtext(%s))", (str(uid),))
            n = con.execute("select count(*) from editor_equipos where user_id = %s", (uid,)).fetchone()[0]
            if n >= MAX_EQUIPOS:
                return False
            con.execute("insert into editor_equipos (user_id, equipo, nombre) values (%s, %s, %s) on conflict do nothing",
                        (uid, equipo, nombre or "Computadora"))
        return True

    def liberar_equipo(self, uid, equipo):
        with self._con() as con:
            return con.execute("delete from editor_equipos where user_id = %s and equipo = %s returning 1",
                               (uid, equipo)).fetchone() is not None


    def prueba_repetida(self, uid, clave):
        """True si esta clave (ej. equipo:<id>) ya dio una prueba gratis a otra cuenta que no se
        suscribio por Mercado Pago; si no, la anota. Quien tiene suscripcion en Mercado Pago ya paso
        por el control de la tarjeta en la web."""
        with self._con() as con:
            con.execute("insert into editor_pruebas_usadas (clave, user_id) values (%s, %s) on conflict do nothing",
                        (clave, uid))
            dueno = con.execute("select user_id from editor_pruebas_usadas where clave = %s", (clave,)).fetchone()
            if not dueno or str(dueno[0]) == str(uid):
                return False
            sub = con.execute("select 1 from editor_suscripciones where user_id = %s and estado = 'authorized' limit 1",
                              (uid,)).fetchone()
        return sub is None


def abrir():
    if os.environ.get("DATABASE_URL"):
        return Postgres(os.environ["DATABASE_URL"])
    if os.environ.get("ALMACEN_CARPETA"):
        return Carpeta(os.environ["ALMACEN_CARPETA"])
    raise RuntimeError("Falta DATABASE_URL (o ALMACEN_CARPETA para probar)")

