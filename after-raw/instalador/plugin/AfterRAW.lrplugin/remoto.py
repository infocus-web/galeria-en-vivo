"""Modo servidor del plugin: lo aprendido y los modelos viven en el servidor, no en la PC.

En la PC solo se leen los RAW (caracteristicas.py) y se mandan esos numeros; el servidor devuelve
los ajustes. Se activa si junto a este archivo hay un servidor.json:
  {"api": "https://...", "supabase_url": "https://<proyecto>.supabase.co", "supabase_anon": "<clave publica>"}
(o si la variable EDITAR_COMO_JANOS_SERVIDOR apunta a un archivo asi, para probar).

La sesion del usuario queda en <carpeta>/cuenta.json (la carpeta de lo aprendido del plugin).

Uso desde el plugin:
  python remoto.py iniciar <carpeta> <archivo>   archivo: email en la 1a linea, contraseña en la 2a (se borra)
  python remoto.py crear   <carpeta> <archivo>   crea la cuenta (Supabase manda un email para confirmarla)
  python remoto.py cerrar  <carpeta>
  python remoto.py estado  <carpeta>             escribe resumen.txt y eventos.txt; imprime CUENTA ...
  python remoto.py licencia <carpeta>            controla la licencia con la fecha del servidor; imprime LICENCIA ...
  python remoto.py liberar <carpeta> <equipo>    cierra la sesion de la cuenta en otra computadora
Cada cuenta se usa en 2 computadoras como mucho: si esta es la tercera, imprime EQUIPOS<tab>max y una linea
EQUIPO<tab>id<tab>nombre<tab>ultimo uso por cada computadora, para elegir cual liberar.
Para pasar a tu cuenta lo que ya aprendiste en esta PC (sin volver a leer los RAW):
  python remoto.py subir   <carpeta> <carpeta_con_lo_aprendido_local>
Para llevar lo aprendido a otra cuenta o pasarselo a otra persona (archivo .afterraw = JSON con gzip):
  python remoto.py exportar <carpeta> <archivo.afterraw>
  python remoto.py importar <carpeta> <archivo.afterraw>   lo suma a lo aprendido de la cuenta y vuelve a aprender
Los errores salen como una linea "ERROR<tab>mensaje" y codigo 3.
"""
import json
import math
import os
import ssl
import sys
import time
import urllib.error
import urllib.request

AQUI = os.path.dirname(os.path.abspath(__file__))
TANDA = 500
VERSION = "1.3.0"
SIN_SESION = ("Falta iniciar sesión: Archivo > Gestor de plugins > After RAW > Tu cuenta.")


class Problema(Exception):
    pass


class EquiposLlenos(Problema):
    """La cuenta ya se usa en el maximo de computadoras."""
    def __init__(self, detalle):
        super().__init__(detalle.get("mensaje") or "Tu cuenta ya se usa en otras computadoras.")
        self.maximo = detalle.get("max", 2)
        self.equipos = detalle.get("equipos") or []


class SinConexion(Problema):
    pass


# Licencia sin internet: se puede seguir usando hasta 24 horas despues del ultimo control con el servidor.
# La fecha que vale es la del servidor; si el reloj de la PC va para atras, se bloquea.
HORAS_SIN_CONEXION = 24
TOLERANCIA_RELOJ = 10 * 60  # segundos que el reloj puede ir para atras sin que se considere un cambio


def config():
    ruta = os.environ.get("EDITAR_COMO_JANOS_SERVIDOR") or os.path.join(AQUI, "servidor.json")
    if not os.path.exists(ruta):
        return None
    with open(ruta, encoding="utf-8-sig") as fh:
        c = json.load(fh)
    return c if c.get("api") else None


def _contexto_ssl():
    """Contexto que verifica el certificado del servidor (nunca se apaga la verificacion).
    El Python de python.org en Mac no trae certificados ("unable to get local issuer certificate",
    usuario de Mac 2026-12-11): se suman los de certifi y los del propio macOS (/etc/ssl/cert.pem)."""
    ctx = ssl.create_default_context()
    archivos = [os.environ.get("SSL_CERT_FILE")]
    try:
        import certifi
        archivos.append(certifi.where())
    except ImportError:
        pass
    archivos.append("/etc/ssl/cert.pem")
    for archivo in archivos:
        if archivo and os.path.isfile(archivo):
            try:
                ctx.load_verify_locations(cafile=archivo)
            except (OSError, ssl.SSLError):
                pass
    return ctx


def _http(metodo, url, cuerpo=None, encabezados=None, timeout=60):
    datos = json.dumps(cuerpo).encode("utf-8") if cuerpo is not None else None
    h = {"Content-Type": "application/json", "Accept": "application/json",
         "User-Agent": f"AfterRAW/{VERSION}"}
    h.update(encabezados or {})
    pedido = urllib.request.Request(url, data=datos, method=metodo, headers=h)
    try:
        with urllib.request.urlopen(pedido, timeout=timeout, context=_contexto_ssl()) as r:
            return r.status, json.loads(r.read() or b"null")
    except urllib.error.HTTPError as e:
        try:
            return e.code, json.loads(e.read() or b"null")
        except ValueError:
            return e.code, None
    except (urllib.error.URLError, TimeoutError, OSError) as e:
        raise SinConexion(f"No se pudo conectar con el servidor ({e}). Revisá la conexión a internet.") from e


# ---------------------------------------------------------------- sesion (Supabase Auth)

def _ruta_cuenta(carpeta):
    return os.path.join(carpeta, "cuenta.json")


def _leer_cuenta(carpeta):
    try:
        with open(_ruta_cuenta(carpeta), encoding="utf-8") as fh:
            return json.load(fh)
    except (OSError, ValueError):
        return None


def _guardar_cuenta(carpeta, j, email=None):
    cuenta = {"email": email or (j.get("user") or {}).get("email"), "access_token": j["access_token"],
              "refresh_token": j["refresh_token"], "vence": time.time() + float(j.get("expires_in", 3600))}
    os.makedirs(carpeta, exist_ok=True)
    tmp = _ruta_cuenta(carpeta) + ".tmp"
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(cuenta, fh)
    os.replace(tmp, _ruta_cuenta(carpeta))
    return cuenta


def _auth(ruta, cuerpo):
    c = config()
    return _http("POST", c["supabase_url"].rstrip("/") + "/auth/v1/" + ruta, cuerpo,
                 {"apikey": c["supabase_anon"]}, timeout=30)


MENSAJES_AUTH = {
    "invalid_credentials": "Email o contraseña incorrectos.",
    "invalid_grant": "Email o contraseña incorrectos.",
    "email_not_confirmed": "Todavía no confirmaste tu email. Abrí el email de After RAW que te mandamos (fijate en Spam o Promociones) y tocá «Confirmar mi cuenta».",
    "weak_password": "La contraseña es muy corta: tiene que tener al menos 6 caracteres.",
    "user_already_exists": "Ya hay una cuenta con ese email. Iniciá sesión.",
    "email_exists": "Ya hay una cuenta con ese email. Iniciá sesión.",
    "over_email_send_rate_limit": "Demasiados intentos seguidos. Esperá unos minutos.",
    "over_request_rate_limit": "Demasiados intentos seguidos. Esperá unos minutos.",
    "validation_failed": "Revisá el email: no parece válido.",
    "email_address_invalid": "Revisá el email: no parece válido.",
    "signup_disabled": "Por ahora no se pueden crear cuentas nuevas.",
}


def _mensaje_auth(j):
    j = j or {}
    codigo = j.get("error_code") or j.get("error") or ""
    if codigo in MENSAJES_AUTH:
        return MENSAJES_AUTH[codigo]
    texto = j.get("msg") or j.get("error_description") or j.get("message") or "no se pudo"
    return f"No se pudo iniciar sesión: {texto}."


def iniciar(carpeta, email, clave):
    s, j = _auth("token?grant_type=password", {"email": email, "password": clave})
    if s != 200:
        raise Problema(_mensaje_auth(j))
    return _guardar_cuenta(carpeta, j, email)


WEB = "https://afterraw.app"


def crear(carpeta, email, clave):
    """Alta en la web: crea la cuenta y manda el email de confirmación (desde afterraw.app)."""
    s, j = _http("POST", WEB + "/api/editor/cuenta", {"email": email, "clave": clave}, timeout=40)
    if s != 200:
        error = j.get("error") if isinstance(j, dict) else None
        raise Problema(error or "No se pudo crear la cuenta. Probá de nuevo.")
    return "confirmar"


def cerrar(carpeta):
    cuenta = _leer_cuenta(carpeta)
    if cuenta:
        try:  # deja libre el lugar de esta computadora (si no hay internet, se libera desde otra o el admin)
            pedir(carpeta, "POST", "/v1/equipos/liberar", {"equipo": _equipo(carpeta)[0]}, timeout=15)
        except Problema:
            pass
        cuenta = _leer_cuenta(carpeta) or cuenta
        try:  # avisa a Supabase (si no hay internet, igual se cierra aca)
            c = config()
            _http("POST", c["supabase_url"].rstrip("/") + "/auth/v1/logout?scope=local", {},
                  {"apikey": c["supabase_anon"], "Authorization": "Bearer " + cuenta["access_token"]}, timeout=10)
        except Problema:
            pass
    for nombre in ("cuenta.json", "resumen.txt", "eventos.txt", "licencia.json"):
        if os.path.exists(os.path.join(carpeta, nombre)):
            os.remove(os.path.join(carpeta, nombre))


def _equipo(carpeta):
    """Id de esta computadora (se crea una vez y queda en la carpeta de After RAW) y su nombre."""
    import platform
    import socket
    import unicodedata
    import uuid
    ruta = os.path.join(carpeta, "equipo.txt")
    eid = ""
    try:
        with open(ruta, encoding="utf-8") as fh:
            eid = fh.read().strip()
    except OSError:
        pass
    if not (8 <= len(eid) <= 64) or not all(ch.isalnum() or ch == "-" for ch in eid):
        eid = str(uuid.uuid4())
        os.makedirs(carpeta, exist_ok=True)
        with open(ruta, "w", encoding="utf-8") as fh:
            fh.write(eid)
    sistema = {"Darwin": "Mac", "Windows": "Windows"}.get(platform.system(), platform.system())
    try:
        host = socket.gethostname().split(".")[0]
    except OSError:
        host = ""
    nombre = f"{host} ({sistema})" if host else sistema
    # los encabezados HTTP van en ASCII: "Estudio-Pablo" en lugar de "Estudio-Pabló"
    nombre = unicodedata.normalize("NFKD", nombre).encode("ascii", "ignore").decode()[:60]
    return eid, nombre or "Computadora"


def _encabezados_equipo(carpeta):
    eid, nombre = _equipo(carpeta)
    return {"X-Equipo": eid, "X-Equipo-Nombre": nombre}


def _token(carpeta, renovar=False):
    cuenta = _leer_cuenta(carpeta)
    if not cuenta:
        raise Problema(SIN_SESION)
    if renovar or cuenta["vence"] - time.time() < 120:
        s, j = _auth("token?grant_type=refresh_token", {"refresh_token": cuenta["refresh_token"]})
        if s != 200:
            if s in (400, 401, 403):
                os.remove(_ruta_cuenta(carpeta))
                raise Problema("La sesión venció. " + SIN_SESION)
            raise Problema(f"No se pudo renovar la sesión (respuesta {s}). Probá de nuevo.")
        cuenta = _guardar_cuenta(carpeta, j, cuenta.get("email"))
    return cuenta["access_token"]


def pedir(carpeta, metodo, ruta, cuerpo=None, timeout=120):
    c = config()
    for renovar in (False, True):
        s, j = _http(metodo, c["api"].rstrip("/") + ruta, cuerpo,
                     {"Authorization": "Bearer " + _token(carpeta, renovar), **_encabezados_equipo(carpeta)}, timeout)
        if s != 401:
            break
    if s == 200:
        return j
    detalle = j.get("detail") if isinstance(j, dict) else None
    if s == 409 and isinstance(detalle, dict) and detalle.get("codigo") == "equipos":
        raise EquiposLlenos(detalle)
    if s == 401:
        if os.path.exists(_ruta_cuenta(carpeta)):
            os.remove(_ruta_cuenta(carpeta))
        raise Problema(detalle if isinstance(detalle, str) else SIN_SESION)
    raise Problema(detalle if isinstance(detalle, str) else f"El servidor respondió con un error ({s}).")


# ---------------------------------------------------------------- lo que usa el plugin

def _numeros(d, sacar=("archivo",)):
    limpio = {}
    for k, v in d.items():
        if k in sacar or v is None:
            continue
        try:
            v = float(v)
        except (TypeError, ValueError):
            continue
        limpio[k] = None if math.isnan(v) or math.isinf(v) else v
    return limpio


def predecir(rutas, perfil, carpeta, procesos=None):
    """Como aplicar.predecir, pero los ajustes los calcula el servidor."""
    from aplicar import extraer
    _token(carpeta)  # sin sesion avisa antes de leer los RAW
    pares = extraer(rutas, procesos) if rutas else []
    resultado = []
    for i in range(0, len(pares), TANDA):
        parte = pares[i:i + TANDA]
        j = pedir(carpeta, "POST", "/v1/predecir", {
            "perfil": perfil, "fotos": [{"id": str(k), "datos": _numeros(f)} for k, (_, f) in enumerate(parte)]})
        por_id = {f["id"]: f["ajustes"] for f in j["fotos"]}
        resultado += [(r, por_id[str(k)]) for k, (r, _) in enumerate(parte) if str(k) in por_id]
    return resultado


def estado(carpeta, resumen=None, imprimir=True):
    """Pregunta al servidor como esta la cuenta y deja resumen.txt y eventos.txt para el plugin."""
    if not _leer_cuenta(carpeta):
        if imprimir:
            print("SIN_SESION")
        return None
    e = pedir(carpeta, "GET", "/v1/estado")
    os.makedirs(carpeta, exist_ok=True)
    with open(os.path.join(carpeta, "resumen.txt"), "w", encoding="utf-8", newline="\n") as fh:
        fh.write((resumen or e["resumen"]) + "\n")
    with open(os.path.join(carpeta, "eventos.txt"), "w", encoding="utf-8", newline="\n") as fh:
        for ev in e["eventos"]:
            fh.write(f"{ev['evento']}\t{ev['fotos']}\n")
    if imprimir:
        si = lambda b: "si" if b else "no"  # noqa: E731
        print(f"CUENTA\t{e['email'] or '-'}\t{e['licencia']}\t{si(e['licencia_ok'])}\t{si(e.get('anterior'))}"
              f"\t{si(e['modelo'])}\t{_dia(_fecha(e.get('creado')))}")
    return e


def _ejemplo(fila, datos):
    import pandas as pd
    import aprender
    vacio = lambda v: v is None or (isinstance(v, float) and math.isnan(v)) or pd.isna(v)  # noqa: E731
    return {"clave": fila["clave"], "evento": fila["evento"],
            "archivo": datos.get("archivo") if datos else None,
            "captura": None if vacio(fila["captura"]) else float(fila["captura"]),
            "WhiteBalance": (str(fila["WhiteBalance"]) or None) if not vacio(fila["WhiteBalance"]) else None,
            "ajustes": {a: None if vacio(fila[a]) else float(fila[a]) for a in aprender.AJUSTES},
            "datos": _numeros(datos) if datos else None}


def agregar(carpeta, lista):
    """aprender.py agregar, guardando en el servidor. Imprime la misma linea RESULTADO."""
    import aprender
    from aplicar import extraer
    _token(carpeta)
    L = aprender.leer_lista(lista)
    if L.empty:
        print("RESULTADO\t0\t0\t0\t0")
        return
    L, sin_editar = aprender.filtrar_lista(L)
    claves = list(L["clave"])
    conocidas = set()
    for i in range(0, len(claves), 1000):
        conocidas |= set(pedir(carpeta, "POST", "/v1/ejemplos/conocidas", {"claves": claves[i:i + 1000]})["conocidas"])
    nuevas = L[~L["clave"].isin(conocidas)]
    datos = dict(extraer(list(nuevas["ruta"]))) if len(nuevas) else {}
    fotos, sin_leer = [], 0
    for _, fila in L.iterrows():
        if fila["clave"] in conocidas:
            fotos.append(_ejemplo(fila, None))
        elif fila["ruta"] in datos:
            fotos.append(_ejemplo(fila, datos[fila["ruta"]]))
        else:
            sin_leer += 1
    r = {"nuevas": 0, "actualizadas": 0, "sin_datos": 0, "sin_editar": 0}
    for i in range(0, len(fotos), 500):
        j = pedir(carpeta, "POST", "/v1/ejemplos", {"fotos": fotos[i:i + 500]})
        for k in r:
            r[k] += j[k]
    print(f"RESULTADO\t{r['nuevas']}\t{r['actualizadas']}\t{sin_leer + r['sin_datos']}\t{sin_editar + r['sin_editar']}")


def _modelo(carpeta, j):
    estado(carpeta, j["resumen"], imprimir=False)
    print("MODELO\t" + ("si" if j["modelo"] else "no"))


def entrenar(carpeta, evento, base):
    _modelo(carpeta, pedir(carpeta, "POST", "/v1/entrenar", {"evento": evento, "base": base}, timeout=900))


def volver(carpeta):
    _modelo(carpeta, pedir(carpeta, "POST", "/v1/volver", {}))


def olvidar(carpeta, evento):
    _modelo(carpeta, pedir(carpeta, "POST", "/v1/olvidar", {"evento": evento}, timeout=900))


def subir(carpeta, local):
    """Sube a la cuenta lo aprendido en modo local (eventos/*.csv) y entrena."""
    import aprender
    df = aprender.leer_eventos(local)
    if not len(df):
        raise Problema(f"No hay nada aprendido en {local}.")
    rasgos = [c for c in df.columns if c not in aprender.META + aprender.AJUSTES]
    fotos = [_ejemplo(fila, {"archivo": fila["archivo"], **{c: fila[c] for c in rasgos}}) for _, fila in df.iterrows()]
    for i in range(0, len(fotos), 500):
        pedir(carpeta, "POST", "/v1/ejemplos", {"fotos": fotos[i:i + 500]})
    print(f"subidas {len(fotos)} fotos de {df['evento'].nunique()} eventos")
    anterior = aprender.cargar_modelo(local)
    entrenar(carpeta, None, anterior["base"] if anterior else "janos4")


FORMATO_PERFIL = "after-raw-perfil"


def exportar(carpeta, archivo):
    """Guarda en un archivo todo lo aprendido de la cuenta (sin fotos, rutas, email ni sesion)."""
    import gzip
    j = pedir(carpeta, "GET", "/v1/perfil", timeout=300)
    if not j.get("fotos"):
        raise Problema("Todavía no aprendió nada de tus ediciones: no hay nada para exportar.")
    tmp = archivo + ".tmp"
    with gzip.open(tmp, "wt", encoding="utf-8") as fh:
        json.dump(j, fh, ensure_ascii=False, separators=(",", ":"))
    os.replace(tmp, archivo)
    print(f"EXPORTADO\t{j['fotos']}\t{len(j.get('eventos') or [])}")


def importar(carpeta, archivo):
    """Suma a la cuenta las fotos de un archivo de perfil y vuelve a aprender."""
    import gzip
    try:
        with gzip.open(archivo, "rt", encoding="utf-8") as fh:
            j = json.load(fh)
    except (OSError, ValueError, EOFError):
        raise Problema("Ese archivo no es un perfil de After RAW (o está dañado).")
    if not isinstance(j, dict) or j.get("formato") != FORMATO_PERFIL:
        raise Problema("Ese archivo no es un perfil de After RAW.")
    if int(j.get("version") or 0) > 1:
        raise Problema("Ese perfil se hizo con una versión más nueva de After RAW. Actualizá el plugin.")
    fotos = []
    for f in j.get("ejemplos") or []:
        if not isinstance(f, dict) or not f.get("clave") or not f.get("evento") or not f.get("datos"):
            continue
        fotos.append({"clave": str(f["clave"])[:400], "evento": str(f["evento"])[:200], "archivo": None,
                      "captura": f.get("captura"), "WhiteBalance": f.get("WhiteBalance"),
                      "ajustes": _numeros(f.get("ajustes") or {}), "datos": _numeros(f["datos"])})
    if not fotos:
        raise Problema("Ese perfil no trae fotos aprendidas.")
    for i in range(0, len(fotos), 500):
        pedir(carpeta, "POST", "/v1/ejemplos", {"fotos": fotos[i:i + 500]})
    print(f"IMPORTADO\t{len(fotos)}\t{len({f['evento'] for f in fotos})}")
    base = j.get("base") if j.get("base") in ("janos4", "graicard") else "janos4"
    entrenar(carpeta, None, base)


def _una_linea(t):
    return " ".join(str(t or "").split())


def estilos(carpeta):
    """Estilos que comparten otros usuarios: una linea ESTILO por cada uno."""
    for e in pedir(carpeta, "GET", "/v1/estilos")["estilos"]:
        print("ESTILO\t" + "\t".join(_una_linea(e.get(k)) for k in ("id", "nombre", "autor", "fotos", "descripcion"))
              + ("\tmio" if e.get("mio") else "\t"))


def publicar(carpeta, archivo):
    """Comparte el estilo aprendido. archivo: nombre, autor y descripcion, una por linea (se borra)."""
    try:
        with open(archivo, encoding="utf-8-sig") as fh:
            lineas = fh.read().split("\n") + ["", "", ""]
    finally:
        if os.path.exists(archivo):
            os.remove(archivo)
    nombre, autor, descripcion = (_una_linea(x) for x in lineas[:3])
    j = pedir(carpeta, "POST", "/v1/estilos/publicar", {"nombre": nombre, "autor": autor, "descripcion": descripcion or None})
    print(f"PUBLICADO\t{j['id']}\t{j['fotos']}")


def quitar(carpeta):
    j = pedir(carpeta, "POST", "/v1/estilos/quitar", {})
    print("QUITADO\t" + ("si" if j["quitado"] else "no"))


def _ruta_control(carpeta):
    return os.path.join(carpeta, "licencia.json")


def _fecha(texto):
    from datetime import datetime
    try:
        return datetime.fromisoformat(texto.replace("Z", "+00:00")).timestamp() if texto else None
    except ValueError:
        return None


def _dia(ts):
    return time.strftime("%d/%m/%Y", time.localtime(ts)) if ts else "-"


def licencia(carpeta):
    """Controla la licencia antes de usar el programa. Vale la fecha del servidor, no la de la PC.

    Con internet: pregunta al servidor y guarda el control (hora del servidor y de la PC).
    Sin internet: deja seguir hasta HORAS_SIN_CONEXION despues del ultimo control, siempre que el reloj
    de la PC no haya ido para atras y la licencia no venza en ese rato. Imprime
    LICENCIA<tab>si|no<tab>alta<tab>vence<tab>controlada<tab>mensaje
    """
    if not _leer_cuenta(carpeta):
        raise Problema(SIN_SESION)
    ahora_pc = time.time()
    ruta = _ruta_control(carpeta)
    previo = None
    if os.path.exists(ruta):
        try:
            with open(ruta, encoding="utf-8") as fh:
                previo = json.load(fh)
        except (OSError, ValueError):
            previo = None
    try:
        e = pedir(carpeta, "GET", "/v1/estado", timeout=20)
    except SinConexion:
        if not previo:
            raise Problema("Para usar After RAW hace falta internet: no se pudo controlar tu licencia.")
        if ahora_pc < previo["pc"] - TOLERANCIA_RELOJ:
            raise Problema("La fecha de tu computadora está atrasada. Corregila (que tome la hora de internet) "
                           "y volvé a probar con internet.")
        pasado = ahora_pc - previo["pc"]
        if pasado > HORAS_SIN_CONEXION * 3600:
            raise Problema(f"Hace más de {HORAS_SIN_CONEXION} horas que After RAW no puede controlar tu licencia. "
                           "Conectate a internet (y fijate que ningún firewall o antivirus lo bloquee).")
        estimado = previo["servidor"] + pasado
        if not previo.get("ok") or (previo.get("vence") and previo["vence"] <= estimado):
            raise Problema("Tu licencia venció. Renovala en afterraw.app para seguir usando el programa.")
        print(f"LICENCIA\tsi\t{_dia(previo.get('alta'))}\t{_dia(previo.get('vence'))}\t{_dia(previo['servidor'])}"
              f"\tSin conexión: se puede usar hasta {HORAS_SIN_CONEXION} horas sin controlar la licencia.")
        return
    servidor = _fecha(e.get("ahora")) or ahora_pc
    control = {"ok": bool(e.get("licencia_ok")), "servidor": servidor, "pc": ahora_pc,
               "vence": _fecha(e.get("vence")), "alta": _fecha(e.get("creado"))}
    os.makedirs(carpeta, exist_ok=True)
    with open(ruta, "w", encoding="utf-8") as fh:
        json.dump(control, fh)
    if not control["ok"]:
        raise Problema("Tu licencia venció. Renovala en afterraw.app para seguir usando el programa.")
    print(f"LICENCIA\tsi\t{_dia(control['alta'])}\t{_dia(control['vence'])}\t{_dia(servidor)}\t{e.get('licencia', '')}")


def liberar(carpeta, equipo):
    pedir(carpeta, "POST", "/v1/equipos/liberar", {"equipo": equipo}, timeout=20)
    print("LIBERADO")


def _imprimir_equipos(e):
    print(f"EQUIPOS\t{e.maximo}")
    for q in e.equipos:
        visto = _dia(_fecha(q.get("visto")))
        nombre = (q.get("nombre") or "Computadora").replace("\t", " ")
        print(f"EQUIPO\t{q.get('equipo')}\t{nombre}\t{visto}")


# ---------------------------------------------------------------- linea de comandos

def _leer_credenciales(archivo):
    try:
        with open(archivo, encoding="utf-8-sig") as fh:
            lineas = fh.read().split("\n")
    finally:
        if os.path.exists(archivo):
            os.remove(archivo)
    email = lineas[0].strip()
    clave = lineas[1].rstrip("\r") if len(lineas) > 1 else ""
    if not email or not clave:
        raise Problema("Completá el email y la contraseña.")
    return email, clave


def main():
    if len(sys.argv) < 3:
        print(__doc__)
        sys.exit(2)
    accion, carpeta = sys.argv[1], sys.argv[2]
    try:
        if not config():
            raise Problema("Falta servidor.json junto al plugin.")
        if accion == "iniciar":
            iniciar(carpeta, *_leer_credenciales(sys.argv[3]))
            estado(carpeta)
        elif accion == "crear":
            email, clave = _leer_credenciales(sys.argv[3])
            r = crear(carpeta, email, clave)
            print(f"CREADA\t{r}\t{email}")
            if r == "lista":
                estado(carpeta)
        elif accion == "cerrar":
            cerrar(carpeta)
            print("SIN_SESION")
        elif accion == "estado":
            estado(carpeta)
        elif accion == "licencia":
            licencia(carpeta)
        elif accion == "liberar":
            liberar(carpeta, sys.argv[3])
        elif accion == "estilos":
            estilos(carpeta)
        elif accion == "publicar":
            publicar(carpeta, sys.argv[3])
        elif accion == "quitar":
            quitar(carpeta)
        elif accion == "subir":
            subir(carpeta, sys.argv[3])
        elif accion == "exportar":
            exportar(carpeta, sys.argv[3])
        elif accion == "importar":
            importar(carpeta, sys.argv[3])
        else:
            raise Problema(f"Acción desconocida: {accion}")
    except EquiposLlenos as e:
        _imprimir_equipos(e)
        print(f"ERROR\t{e}")
        sys.exit(3)
    except Problema as e:
        print(f"ERROR\t{e}")
        sys.exit(3)


if __name__ == "__main__":
    sys.path.insert(0, AQUI)
    main()
