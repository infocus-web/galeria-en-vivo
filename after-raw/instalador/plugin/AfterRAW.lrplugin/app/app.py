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
        elif ruta == '/plugin/respuesta':
            with ESTADO.bloqueo:
                ESTADO.respuestas[str(datos.get('id'))] = datos
        self._responder('ok')


AL_FRENTE = threading.Lock()
MINIMIZADA = {}  # id(ventana) -> True mientras esta minimizada


class Api:
    """Lo que llama el JavaScript de la ventana (window.pywebview.api.*)."""

    def __init__(self, demo):
        self.demo = demo

    def estado(self):
        with ESTADO.bloqueo:
            ctx = dict(ESTADO.contexto)
            resp = dict(ESTADO.respuestas)
        conectado = self.demo or (time.time() - ESTADO.ultimo_contacto) < 3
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

    def crear_coleccion(self):
        return ESTADO.encolar('crearColeccion')

    def confirmar(self, params):
        """Respuesta al resumen que espera el plugin: decision=hacer|cancelar, para=<id del resumen>, casillas..."""
        limpio = {k: str(v).replace('\r', ' ').replace('\n', ' ')
                  for k, v in (params or {}).items() if k.isidentifier()}
        return ESTADO.encolar('confirmar', **limpio)

    def al_frente(self):
        """Trae la ventana adelante (la usa el resumen para confirmar: si estaba minimizada o tapada por
        Lightroom, nadie lo veia y a los 10 minutos se cancelaba sin aplicar nada).
        1.19: en un hilo aparte y de a una vez. Dos llamadas seguidas (restore/show/on_top esperan al hilo de la
        ventana) la dejaban "No responde" al terminar Todo en un clic. Restore solo si estaba minimizada."""
        if not AL_FRENTE.acquire(blocking=False):
            return False  # ya hay una en curso

        def traer():
            try:
                for w in webview.windows:
                    if MINIMIZADA.get(id(w)):
                        try:
                            w.restore()
                        except Exception:
                            pass
                    try:
                        w.on_top = True
                        time.sleep(1.5)
                        w.on_top = False
                    except Exception:
                        pass
            finally:
                AL_FRENTE.release()

        threading.Thread(target=traer, daemon=True).start()
        return True

    def cerrar(self):
        for w in webview.windows:
            w.destroy()


DEMO = {
    'nombre': 'After RAW', 'version': '1.15', 'donde': 'Fiesta (demo, sin Lightroom)', 'nFotos': 0,
    'prefs': {'rechazar': True, 'revelar': True, 'encuadrar': True, 'byn': True, 'rescatar': True,
              'nivelRechazo': 3, 'nivelRescate': 3, 'piel': True, 'nivelPiel': 2, 'luz': True, 'perfil': 'janos4', 'preset': '', 'intensidad': 100},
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
        tmp = a.sesion + '.tmp'
        with open(tmp, 'w', encoding='utf-8') as fh:
            json.dump({'puerto': servidor.server_address[1], 'token': TOKEN, 'pid': os.getpid()}, fh)
        os.replace(tmp, a.sesion)  # el plugin nunca lee un archivo a medias

    ventana = webview.create_window(
        'After RAW', os.path.join(AQUI, 'ui', 'index.html'), js_api=Api(demo),
        width=760, height=840, min_size=(680, 600), background_color='#353535')
    ventana.events.minimized += lambda *x: MINIMIZADA.__setitem__(id(ventana), True)
    ventana.events.restored += lambda *x: MINIMIZADA.__setitem__(id(ventana), False)
    ventana.events.maximized += lambda *x: MINIMIZADA.__setitem__(id(ventana), False)
    try:
        webview.start(private_mode=True)
    finally:
        servidor.shutdown()
        if a.sesion:
            try:
                os.remove(a.sesion)
            except OSError:
                pass


if __name__ == '__main__':
    sys.exit(main())
