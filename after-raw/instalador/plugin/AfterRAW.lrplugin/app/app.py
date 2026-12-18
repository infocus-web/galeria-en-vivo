"""After RAW · ventana propia en modo noche (pywebview + WebView2).

La abre el plugin de Lightroom (Puente.lua) así:
    pythonw.exe app.py --sesion <archivo.json>
Al arrancar elige un puerto libre en 127.0.0.1 y un token al azar, y los escribe en <archivo.json>
para que el plugin se conecte. La app NUNCA toca el catálogo: solo junta lo que elige el usuario y
lo deja en una cola; el plugin la consulta cada ~0,4 s con LrHttp, hace el trabajo con el SDK
(con su confirmación de siempre adentro de Lightroom) y devuelve estado y progreso.

Protocolo (todo con ?t=<token>):
    GET  /plugin/siguiente   -> próximo comando como texto "accion\nclave=valor\n..." (vacío si no hay)
    POST /plugin/estado      <- JSON con el contexto de Lightroom (catálogo, fotos, preferencias, progreso)
    POST /plugin/respuesta   <- JSON {id, ok, ...} con la respuesta a un comando (ping, ejecutar, confirmar)
    El contexto trae "confirmacion" mientras Todo en un clic espera que el usuario confirme el resumen acá
    (en vez del diálogo gris de Lightroom); la ventana contesta con el comando "confirmar".
    GET  /plugin/vivo        -> "si" mientras la ventana esté abierta (el plugin corta cuando falla)
Sin --sesion arranca en modo demo (para ver la ventana sin Lightroom).
"""
import argparse
import json
import os
import secrets
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

import webview

AQUI = os.path.dirname(os.path.abspath(__file__))


class Estado:
    def __init__(self):
        self.bloqueo = threading.Lock()
        self.cola = []              # comandos para el plugin
        self.contexto = {}          # lo último que mandó Lightroom
        self.respuestas = {}        # id -> respuesta del plugin
        self.ultimo_contacto = 0.0  # hora del último pedido del plugin
        self.hora_contexto = 0.0    # hora en que llegó ese contexto
        self.archivo_avance = None  # <sesion>.prog: avance que el plugin escribe mientras tiene el catálogo tomado
        self.siguiente_id = 1

    def encolar(self, accion, **datos):
        with self.bloqueo:
            ident = str(self.siguiente_id)
            self.siguiente_id += 1
            self.cola.append((ident, accion, datos))
            return ident


ESTADO = Estado()
TOKEN = secrets.token_hex(16)


class Manejador(BaseHTTPRequestHandler):
    def log_message(self, *a):  # sin ruido en consola
        pass

    def _ok_token(self):
        q = parse_qs(urlparse(self.path).query)
        if q.get('t', [''])[0] != TOKEN:
            self.send_response(403)
            self.end_headers()
            return False
        ESTADO.ultimo_contacto = time.time()
        return True

    def _responder(self, texto, tipo='text/plain; charset=utf-8'):
        cuerpo = texto.encode('utf-8')
        self.send_response(200)
        self.send_header('Content-Type', tipo)
        self.send_header('Content-Length', str(len(cuerpo)))
        self.end_headers()
        self.wfile.write(cuerpo)

    def do_GET(self):
        if not self._ok_token():
            return
        ruta = urlparse(self.path).path
        if ruta == '/plugin/vivo':
            self._responder('si')
        elif ruta == '/plugin/siguiente':
            with ESTADO.bloqueo:
                cmd = ESTADO.cola.pop(0) if ESTADO.cola else None
            if not cmd:
                self._responder('')
                return
            ident, accion, datos = cmd
            lineas = [accion, 'id=' + ident] + [f'{k}={v}' for k, v in datos.items()]
            self._responder('\n'.join(lineas) + '\n')
        else:
            self.send_response(404)
            self.end_headers()

    def do_POST(self):
        if not self._ok_token():
            return
        largo = int(self.headers.get('Content-Length') or 0)
        try:
            datos = json.loads(self.rfile.read(largo).decode('utf-8') or '{}')
        except ValueError:
            datos = {}
        ruta = urlparse(self.path).path
        if ruta == '/plugin/estado':
            with ESTADO.bloqueo:
                ESTADO.contexto = datos
                ESTADO.hora_contexto = time.time()
        elif ruta == '/plugin/respuesta':
            with ESTADO.bloqueo:
                ESTADO.respuestas[str(datos.get('id'))] = datos
        self._responder('ok')


def _leer_avance():
    """(datos, hora) del archivo de avance del plugin, o (None, 0) si no está o quedó a medio escribir."""
    archivo = ESTADO.archivo_avance
    if not archivo:
        return None, 0
    try:
        hora = os.path.getmtime(archivo)
        with open(archivo, encoding='utf-8') as fh:
            datos = json.load(fh)
    except (OSError, ValueError):
        return None, 0
    return (datos, hora) if isinstance(datos, dict) else (None, 0)


AL_FRENTE = threading.Lock()


def _ventanas_propias():
    """Ventanas visibles de este proceso (la de After RAW)."""
    import ctypes
    from ctypes import wintypes
    u = ctypes.windll.user32
    pid, hwnds = os.getpid(), []

    @ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)
    def cada(hwnd, _):
        dueño = wintypes.DWORD()
        u.GetWindowThreadProcessId(hwnd, ctypes.byref(dueño))
        if dueño.value == pid and u.IsWindowVisible(hwnd) and u.GetWindowTextLengthW(hwnd) > 0:
            hwnds.append(hwnd)
        return True

    u.EnumWindows(cada, 0)
    return hwnds


def _traer_al_frente():
    try:
        import ctypes
        u = ctypes.windll.user32
        for hwnd in _ventanas_propias():
            if u.IsIconic(hwnd):
                u.ShowWindow(hwnd, 9)  # SW_RESTORE
            # arriba de todo un instante y despues normal (sin quedar "siempre visible")
            u.SetWindowPos(hwnd, -1, 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0010)  # TOPMOST, sin mover ni activar
            u.SetWindowPos(hwnd, -2, 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0010)  # NOTOPMOST
            u.SetForegroundWindow(hwnd)  # si Windows no lo deja, por lo menos queda adelante
    except Exception:
        pass
    finally:
        AL_FRENTE.release()


class Api:
    """Lo que llama el JavaScript de la ventana (window.pywebview.api.*)."""

    def __init__(self, demo):
        self.demo = demo

    def estado(self):
        VIGIA['ultimo'] = time.time()
        with ESTADO.bloqueo:
            ctx = dict(ESTADO.contexto)
            resp = dict(ESTADO.respuestas)
            hora_contexto = ESTADO.hora_contexto
        conectado = self.demo or (time.time() - ESTADO.ultimo_contacto) < 3
        # mientras Lightroom escribe en el catálogo el plugin no manda el contexto: si su archivo de avance es más
        # nuevo, manda ese (porcentaje de "Aplicar en Lightroom") y la ventana no muestra "Sin conexión"
        avance, hora_avance = _leer_avance()
        prog = ctx.get('progreso')
        if avance and hora_avance > hora_contexto and isinstance(prog, dict) and prog.get('activo'):
            ctx['progreso'] = dict(prog, **{k: avance[k] for k in ('texto', 'fraccion', 'indeterminado') if k in avance})
            if time.time() - hora_avance < 15:
                conectado = True
        if self.demo and not ctx:
            ctx = DEMO
        return {'conectado': conectado, 'demo': self.demo, 'contexto': ctx, 'respuestas': resp}

    def ping(self):
        return ESTADO.encolar('ping', enviado=f'{time.time():.3f}')

    def ejecutar(self, params):
        limpio = {k: str(v) for k, v in (params or {}).items() if k.isidentifier()}
        return ESTADO.encolar('ejecutar', **limpio)

    def aprender(self, params):
        """Aprender de fotos editadas: origen=seleccion|coleccion, evento=<nombre> (vacio: la carpeta)."""
        limpio = {k: str(v).replace('\r', ' ').replace('\n', ' ')
                  for k, v in (params or {}).items() if k.isidentifier()}
        return ESTADO.encolar('aprender', **limpio)

    def guardar_intensidad(self, valor):
        return ESTADO.encolar('intensidad', valor=str(int(float(valor))))

    def crear_coleccion(self):
        return ESTADO.encolar('crearColeccion')

    def confirmar(self, params):
        """Respuesta al resumen que espera el plugin: decision=hacer|cancelar, para=<id del resumen>, casillas..."""
        limpio = {k: str(v).replace('\r', ' ').replace('\n', ' ')
                  for k, v in (params or {}).items() if k.isidentifier()}
        return ESTADO.encolar('confirmar', **limpio)

    def al_frente(self):
        """Trae la ventana adelante (la usa el resumen para confirmar y el final de la corrida).
        1.19: con la API de Windows (ctypes) y en un hilo aparte. NUNCA con window.on_top: pywebview pone TopMost
        desde otro hilo y eso traba todo el proceso (lo reproduje: con on_top la ventana queda "No responde").
        ctypes suelta el GIL mientras espera, asi el hilo de la ventana sigue atendiendo."""
        if not AL_FRENTE.acquire(blocking=False):
            return False  # ya hay una en curso
        threading.Thread(target=_traer_al_frente, daemon=True).start()
        return True

    def cerrar(self):
        for w in webview.windows:
            w.destroy()


# Vigia de la pagina (Pablo 2026-12-12, Glorias del Kantry): al terminar una corrida pesada la ventana quedo gris
# y vacia. Es el gris de fondo de la ventana: WebView2 perdio la pagina (se le cayo el proceso que la dibuja) y el
# JavaScript dejo de preguntar el estado. Si pasan 15 s sin que la pagina pregunte, se la vuelve a cargar.
VIGIA = {'ultimo': 0.0, 'recargas': 0}


def _anotar(texto):
    try:
        with open(os.path.join(os.environ.get('TEMP', AQUI), 'after_raw_ventana.log'), 'a', encoding='utf-8') as fh:
            fh.write(time.strftime('%Y-%m-%d %H:%M:%S ') + texto + '\n')
    except OSError:
        pass


def _vigilar(ventana, url):
    # pywebview sirve la pagina por su propio servidor local: para recargar hace falta esa direccion, no el archivo
    while not VIGIA['ultimo']:
        time.sleep(1)
        if not webview.windows:
            return
    try:
        url = ventana.get_current_url() or url
    except Exception:  # noqa: BLE001
        pass
    while True:
        time.sleep(5)
        if not webview.windows:
            return
        ultimo = VIGIA['ultimo']
        if ultimo and time.time() - ultimo > 15:
            VIGIA['recargas'] += 1
            _anotar(f'la pagina no contesta hace {time.time() - ultimo:.0f} s: se recarga (vez {VIGIA["recargas"]})')
            VIGIA['ultimo'] = time.time()  # le da tiempo a cargar antes de volver a intentar
            try:
                # misma direccion = WebView2 no hace nada: se le agrega ?r=N para que la cargue de nuevo
                ventana.load_url(f"{url.split('?')[0]}?r={VIGIA['recargas']}")
            except Exception as e:  # noqa: BLE001
                _anotar(f'no se pudo recargar: {e!r}')


DEMO = {
    'nombre': 'After RAW', 'version': '1.15', 'donde': 'Fiesta (demo, sin Lightroom)', 'nFotos': 0,
    'prefs': {'rechazar': True, 'revelar': True, 'encuadrar': True, 'byn': True, 'rescatar': True,
              'nivelRechazo': 3, 'nivelRescate': 3, 'piel': True, 'nivelPiel': 2, 'bynCuantas': 1, 'bynDe': 3, 'luz': True, 'perfil': 'janos4', 'preset': '', 'intensidad': 100},
    'perfiles': [{'title': 'Estilo After RAW (de fábrica)', 'value': 'janos4'}],
    'presets': [{'title': 'Ninguno (solo After RAW)', 'value': ''}],
    'progreso': {'activo': False, 'texto': '', 'fraccion': 0},
    'ultimoResumen': '', 'foto': {'nombre': '', 'cambios': ''}, 'colecciones': '', 'aprendido': '',
    'licencia': 'Versión de prueba',
}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--sesion', help='archivo donde dejar puerto y token para el plugin')
    a = ap.parse_args()
    demo = not a.sesion

    servidor = ThreadingHTTPServer(('127.0.0.1', 0), Manejador)
    threading.Thread(target=servidor.serve_forever, daemon=True).start()
    if a.sesion:
        ESTADO.archivo_avance = a.sesion + '.prog'  # el mismo nombre que arma Puente.lua
        tmp = a.sesion + '.tmp'
        with open(tmp, 'w', encoding='utf-8') as fh:
            json.dump({'puerto': servidor.server_address[1], 'token': TOKEN, 'pid': os.getpid()}, fh)
        os.replace(tmp, a.sesion)  # el plugin nunca lee un archivo a medias

    url = os.path.join(AQUI, 'ui', 'index.html')
    ventana = webview.create_window(
        'After RAW', url, js_api=Api(demo),
        width=760, height=840, min_size=(680, 600), background_color='#353535')
    try:
        webview.start(lambda: threading.Thread(target=_vigilar, args=(ventana, url), daemon=True).start(),
                      private_mode=True)
    finally:
        servidor.shutdown()
        if a.sesion:
            for archivo in (a.sesion, ESTADO.archivo_avance):
                try:
                    os.remove(archivo)
                except OSError:
                    pass


if __name__ == '__main__':
    sys.exit(main())
