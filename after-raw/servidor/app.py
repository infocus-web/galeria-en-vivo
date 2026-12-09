"""Servidor de "After RAW".

Guarda lo que aprende de cada usuario y predice los ajustes. El plugin manda solo numeros (las
caracteristicas que saca de cada RAW en la PC del usuario): ni fotos ni modelos viajan nunca.

Variables de entorno:
  SUPABASE_URL, SUPABASE_ANON_KEY  para validar la sesion de cada usuario (Supabase Auth)
  DATABASE_URL                     Postgres de Supabase
  DIAS_PRUEBA                      dias de prueba gratis para cada cuenta nueva (7)
  ENTRENAMIENTOS                   cuantos entrenamientos a la vez como maximo (2)
Solo para probar en la PC (nunca en el servidor de verdad):
  ALMACEN_CARPETA                  guarda en una carpeta en lugar de Postgres
  AUTH_PRUEBA=1                    acepta el token "prueba:<usuario>" sin Supabase

Correr:  uvicorn servidor.app:app --host 0.0.0.0 --port 8000   (desde la carpeta del proyecto)
"""
import os
import sys
import threading
import time
import re
from typing import Literal, Optional

import numpy as np
import pandas as pd
from fastapi import Depends, FastAPI, Header, HTTPException
from pydantic import BaseModel, Field

AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(AQUI))  # aplicar.py y aprender.py estan en la carpeta de arriba
sys.path.insert(0, AQUI)

import aprender  # noqa: E402
import almacen  # noqa: E402
from aplicar import cargar_fabrica, predecir_perfil  # noqa: E402

VERSION = "1.0.0"
SUPABASE_URL = os.environ.get("SUPABASE_URL", "").rstrip("/")
SUPABASE_ANON = os.environ.get("SUPABASE_ANON_KEY", "")
AUTH_PRUEBA = os.environ.get("AUTH_PRUEBA") == "1"

app = FastAPI(title="After RAW", version=VERSION, docs_url=None, redoc_url=None, openapi_url=None)
ALM = almacen.abrir()
FABRICA = cargar_fabrica()
ENTRENANDO = threading.BoundedSemaphore(int(os.environ.get("ENTRENAMIENTOS", "2")))
Perfil = Literal["janos4", "graicard"]


# ---------------------------------------------------------------- sesion y licencia

class Usuario(BaseModel):
    id: str
    email: Optional[str] = None


_sesiones = {}  # token -> (usuario, hasta cuando vale sin volver a preguntarle a Supabase)


def usuario(authorization: Optional[str] = Header(None)) -> Usuario:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(401, "Falta iniciar sesión en el plugin.")
    token = authorization[7:].strip()
    if AUTH_PRUEBA and token.startswith("prueba:"):
        return Usuario(id=token[7:], email=token[7:] + "@prueba")
    hit = _sesiones.get(token)
    if hit and hit[1] > time.time():
        return hit[0]
    if not SUPABASE_URL:
        raise HTTPException(500, "El servidor no tiene configurado SUPABASE_URL.")
    import httpx
    try:
        r = httpx.get(f"{SUPABASE_URL}/auth/v1/user", timeout=15,
                      headers={"apikey": SUPABASE_ANON, "Authorization": f"Bearer {token}"})
    except httpx.HTTPError:
        raise HTTPException(503, "No se pudo verificar la sesión. Probá de nuevo en un rato.")
    if r.status_code != 200:
        raise HTTPException(401, "La sesión venció. Volvé a iniciar sesión en el plugin.")
    j = r.json()
    u = Usuario(id=j["id"], email=j.get("email"))
    if len(_sesiones) > 5000:
        _sesiones.clear()
    _sesiones[token] = (u, time.time() + 120)
    return u


EQUIPO = re.compile(r"^[0-9A-Za-z-]{8,64}$")


def equipo_permitido(u: Usuario = Depends(usuario),
                     x_equipo: Optional[str] = Header(None),
                     x_equipo_nombre: Optional[str] = Header(None)) -> Usuario:
    """Cada cuenta se usa en MAX_EQUIPOS computadoras como mucho.

    El plugin manda X-Equipo (un id que genera una vez por computadora) y X-Equipo-Nombre.
    Los plugins viejos no lo mandan: siguen andando como antes (nadie queda bloqueado de golpe).
    """
    if not x_equipo:
        return u
    if not EQUIPO.match(x_equipo):
        raise HTTPException(400, "Id de computadora inválido.")
    nombre = (x_equipo_nombre or "").strip()[:60] or None
    if not ALM.usar_equipo(u.id, x_equipo, nombre):
        raise HTTPException(409, {"codigo": "equipos", "max": almacen.MAX_EQUIPOS,
                                  "mensaje": f"Tu cuenta ya se usa en {almacen.MAX_EQUIPOS} computadoras.",
                                  "equipos": ALM.equipos(u.id)})
    # la prueba gratis es una sola vez por computadora
    lic = ALM.licencia(u.id)
    if lic["estado"] == "prueba" and ALM.prueba_repetida(u.id, "equipo:" + x_equipo):
        raise HTTPException(402, "Esta computadora ya usó la prueba gratis de After RAW con otra cuenta. "
                                 "Para seguir usándolo, suscribite en afterraw.app.")
    return u


def con_licencia(u: Usuario = Depends(equipo_permitido)) -> Usuario:
    lic = ALM.licencia(u.id)
    if not almacen.licencia_vigente(lic):
        raise HTTPException(402, "Tu licencia venció. Renovala para seguir usando el plugin.")
    return u


def texto_licencia(lic):
    vence = lic.get("vence")
    fecha = vence.strftime("%d/%m/%Y") if vence else None
    if not almacen.licencia_vigente(lic):
        return "vencida" + (f" (el {fecha})" if fecha else "")
    nombre = "de prueba" if lic["estado"] == "prueba" else "activa"
    return nombre + (f" hasta el {fecha}" if fecha else "")


# ---------------------------------------------------------------- pedidos

Numeros = dict[str, Optional[float]]


class Foto(BaseModel):
    id: str = Field(max_length=100)
    datos: Numeros


# "estilo:<id>" usa un estilo compartido por otro usuario (seccion Estilos)
ESTILO = re.compile(r"^estilo:[0-9a-fA-F-]{36}$")


class PedidoPredecir(BaseModel):
    perfil: str = Field("aprendido", pattern=r"^(aprendido|janos4|graicard|estilo:[0-9a-fA-F-]{36})$")
    fotos: list[Foto] = Field(max_length=2000)


class PedidoClaves(BaseModel):
    claves: list[str] = Field(max_length=2000)


class Ejemplo(BaseModel):
    clave: str = Field(max_length=400)
    evento: str = Field(min_length=1, max_length=200)
    archivo: Optional[str] = Field(None, max_length=300)
    captura: Optional[float] = None
    WhiteBalance: Optional[str] = Field(None, max_length=50)
    Grayscale: Optional[str] = Field(None, max_length=10)
    ajustes: Numeros
    datos: Optional[Numeros] = None  # None: el servidor ya tiene los datos de esta foto


class PedidoEjemplos(BaseModel):
    fotos: list[Ejemplo] = Field(max_length=1000)


class PedidoEntrenar(BaseModel):
    evento: Optional[str] = Field(None, max_length=200)
    base: Perfil = "janos4"


class PedidoOlvidar(BaseModel):
    evento: str = Field(max_length=200)


class PedidoLiberar(BaseModel):
    equipo: str = Field(min_length=8, max_length=64)


class PedidoPublicar(BaseModel):
    nombre: str = Field(min_length=2, max_length=60)
    autor: str = Field(min_length=2, max_length=60)
    descripcion: Optional[str] = Field(None, max_length=400)


# ---------------------------------------------------------------- rutas

@app.get("/salud")
def salud():
    return {"ok": True, "version": VERSION}


@app.get("/v1/estado")
def estado(u: Usuario = Depends(equipo_permitido)):
    lic = ALM.licencia(u.id)
    A = ALM.modelo(u.id)
    eventos = ALM.eventos(u.id)
    resumen = A["resumen"] if A else aprender.pocas_fotos(sum(n for _, n in eventos))
    iso = lambda d: d.isoformat() if d else None  # noqa: E731
    return {"email": u.email, "licencia": texto_licencia(lic), "licencia_ok": almacen.licencia_vigente(lic),
            # fechas para el control de la licencia en la PC: vale la hora del servidor, no la de la PC
            "ahora": almacen._ahora().isoformat(), "vence": iso(lic.get("vence")), "creado": iso(lic.get("creado")),
            "modelo": A is not None, "base": A["base"] if A else None, "anterior": ALM.hay_anterior(u.id),
            "eventos": [{"evento": e, "fotos": n} for e, n in eventos], "resumen": resumen}


@app.post("/v1/predecir")
def predecir(p: PedidoPredecir, u: Usuario = Depends(con_licencia)):
    if not p.fotos:
        return {"perfil": p.perfil, "fotos": []}
    X = pd.DataFrame([f.datos for f in p.fotos]).astype(float)
    perfil, pred = p.perfil, None
    if ESTILO.match(perfil):
        A = ALM.modelo_estilo(perfil.split(":", 1)[1])
        if not A:
            raise HTTPException(404, "Ese estilo ya no está compartido. Elegí otro en Gestor de plugins > After RAW.")
        pred = aprender.aplicar_modelo(A, X, FABRICA)
    elif perfil == "aprendido":
        A = ALM.modelo(u.id)
        if A:
            pred = aprender.aplicar_modelo(A, X, FABRICA)
        else:
            perfil = "janos4"
    if pred is None:
        pred = predecir_perfil(X, FABRICA, perfil)
    return {"perfil": perfil,
            "fotos": [{"id": f.id, "ajustes": {k: float(v[i]) for k, v in pred.items()
                                               if np.isfinite(v[i])}}
                      for i, f in enumerate(p.fotos)]}


@app.post("/v1/ejemplos/conocidas")
def conocidas(p: PedidoClaves, u: Usuario = Depends(con_licencia)):
    return {"conocidas": sorted(ALM.claves_con_datos(u.id, p.claves))}


@app.post("/v1/ejemplos")
def ejemplos(p: PedidoEjemplos, u: Usuario = Depends(con_licencia)):
    if not p.fotos:
        return {"nuevas": 0, "actualizadas": 0, "sin_datos": 0, "sin_editar": 0}
    por_clave = {f.clave: f for f in p.fotos}
    L = pd.DataFrame([{"clave": f.clave, "evento": f.evento, "captura": f.captura,
                       "WhiteBalance": f.WhiteBalance or "", "Grayscale": f.Grayscale or "",
                       **{a: f.ajustes.get(a) for a in aprender.AJUSTES}} for f in p.fotos])
    L, sin_editar = aprender.filtrar_lista(L)
    filas = []
    for _, fila in L.iterrows():
        f = por_clave[fila["clave"]]
        filas.append({"clave": f.clave, "evento": f.evento, "archivo": f.archivo,
                      "captura": None if pd.isna(fila["captura"]) else float(fila["captura"]),
                      "WhiteBalance": f.WhiteBalance,
                      "ajustes": {a: (None if pd.isna(fila[a]) else float(fila[a])) for a in aprender.AJUSTES},
                      "datos": f.datos})
    nuevas, actualizadas = ALM.guardar_ejemplos(u.id, filas)
    return {"nuevas": nuevas, "actualizadas": actualizadas,
            "sin_datos": len(filas) - nuevas - actualizadas, "sin_editar": sin_editar}


def _entrenar(uid, evento, base):
    anterior = ALM.modelo(uid)
    if not ENTRENANDO.acquire(timeout=600):
        raise HTTPException(503, "El servidor está ocupado aprendiendo. Probá de nuevo en unos minutos.")
    try:
        df = aprender.preparar_ejemplos(ALM.ejemplos(uid))
        A, texto = aprender.entrenar_df(df, anterior, evento, base, FABRICA)
    finally:
        ENTRENANDO.release()
    if A is not None:
        ALM.guardar_modelo(uid, A)
    return A, texto


@app.post("/v1/entrenar")
def entrenar(p: PedidoEntrenar, u: Usuario = Depends(con_licencia)):
    A, texto = _entrenar(u.id, p.evento, p.base)
    return {"modelo": A is not None, "resumen": texto}


@app.post("/v1/volver")
def volver(u: Usuario = Depends(usuario)):
    if not ALM.cambiar_modelos(u.id):
        raise HTTPException(409, "No hay un modelo anterior.")
    return {"modelo": True, "resumen": aprender.VOLVIO + ALM.modelo(u.id)["resumen"]}


@app.post("/v1/olvidar")
def olvidar(p: PedidoOlvidar, u: Usuario = Depends(usuario)):
    anterior = ALM.modelo(u.id)
    ALM.olvidar(u.id, p.evento)
    A, texto = _entrenar(u.id, None, anterior["base"] if anterior else "janos4")
    if A is None:
        ALM.borrar_modelos(u.id)
    return {"modelo": A is not None, "resumen": texto}


@app.get("/v1/perfil")
def perfil(u: Usuario = Depends(con_licencia)):
    """Todo lo aprendido de este usuario, para guardarlo en un archivo (Exportar mi perfil)."""
    A = ALM.modelo(u.id)
    ej = ALM.ejemplos_para_exportar(u.id)
    eventos = {}
    for f in ej:
        eventos[f["evento"]] = eventos.get(f["evento"], 0) + 1
    return {"formato": "after-raw-perfil", "version": 1, "creado": almacen._ahora().isoformat(timespec="seconds"),
            "base": A["base"] if A else "janos4", "fotos": len(ej),
            "eventos": [{"evento": e, "fotos": n} for e, n in sorted(eventos.items())], "ejemplos": ej}


# ---------------------------------------------------------------- estilos compartidos

MINIMO_FOTOS_PARA_COMPARTIR = 200


@app.get("/v1/estilos")
def estilos(u: Usuario = Depends(con_licencia)):
    return {"estilos": ALM.estilos(u.id)}


@app.post("/v1/estilos/publicar")
def publicar(p: PedidoPublicar, u: Usuario = Depends(con_licencia)):
    A = ALM.modelo(u.id)
    if not A:
        raise HTTPException(409, "Todavía no aprendió nada de tus ediciones. Usá primero \"Aprender de este evento\".")
    if int(A["fotos"]) < MINIMO_FOTOS_PARA_COMPARTIR:
        raise HTTPException(409, f"Para compartir tu estilo tiene que haber aprendido de al menos "
                                 f"{MINIMO_FOTOS_PARA_COMPARTIR} fotos (lleva {int(A['fotos'])}).")
    limpio = lambda t: " ".join((t or "").split())  # noqa: E731
    eid = ALM.publicar_estilo(u.id, limpio(p.nombre), limpio(p.autor), limpio(p.descripcion) or None, A)
    return {"id": eid, "fotos": int(A["fotos"])}


@app.post("/v1/estilos/quitar")
def quitar(u: Usuario = Depends(usuario)):
    return {"quitado": ALM.despublicar_estilo(u.id)}


# ---------------------------------------------------------------- computadoras de la cuenta

@app.get("/v1/equipos")
def equipos(u: Usuario = Depends(usuario)):
    return {"max": almacen.MAX_EQUIPOS, "equipos": ALM.equipos(u.id)}


@app.post("/v1/equipos/liberar")
def liberar_equipo(p: PedidoLiberar, u: Usuario = Depends(usuario)):
    """Cierra la sesión de After RAW en una de tus computadoras (para entrar desde otra)."""
    return {"ok": ALM.liberar_equipo(u.id, p.equipo), "equipos": ALM.equipos(u.id)}
