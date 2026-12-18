"""Prueba del Python de After RAW tal como queda instalado (Pablo, 2026-12-13: "presta atencion a los que usan mac").

No puede abrir Lightroom: prueba lo que el plugin le pide a Python, con los mismos argumentos que usan los .lua.
    python3 probar_mac.py <carpeta del plugin> <carpeta con fotos de prueba>
Copia las fotos a una carpeta con espacios, acentos y ñ (como las de los eventos) y corre cada script.
Sale con 1 si algo falla. Lo corre GitHub Actions en una Mac (probar-mac.yml y publicar-after-raw.yml).
"""
import glob
import os
import shutil
import subprocess
import sys
import tempfile
import time

PLUGIN, FOTOS = sys.argv[1], sys.argv[2]
PY = sys.executable
fallas = []


def paso(nombre, args, salida=None, minimo=1):
    t = time.time()
    r = subprocess.run([PY] + args, cwd=PLUGIN, capture_output=True, text=True, encoding="utf-8", errors="replace")
    seg = time.time() - t
    texto = (r.stdout + r.stderr).strip()
    mal = r.returncode != 0 or "Traceback" in texto
    lineas = 0
    if not mal and salida:
        if not os.path.exists(salida):
            mal, texto = True, texto + "\n(no escribió " + salida + ")"
        else:
            with open(salida, encoding="utf-8") as fh:
                lineas = sum(1 for _ in fh)
            if lineas < minimo:
                mal, texto = True, texto + f"\n(salida con {lineas} líneas, se esperaban {minimo} o más)"
    print(("FALLA " if mal else "ok    ") + f"{nombre} ({seg:.0f} s" + (f", {lineas} líneas" if salida else "") + ")")
    if mal:
        print("      " + texto[-3000:].replace("\n", "\n      "))
        fallas.append(nombre)
        if os.environ.get("GITHUB_ACTIONS"):  # que se lea en el resumen de la corrida
            print("::error title=" + nombre.split(" (")[0] + "::" + texto[-900:].replace("%", "%25").replace("\n", "%0A"))
    elif salida and lineas:
        with open(salida, encoding="utf-8") as fh:
            print("      " + "      ".join(fh.readlines()[:4]).rstrip())


# 1. que carguen todos los módulos y librerías (las de Mac se instalan aparte: MediaPipe)
modulos = ["numpy", "cv2", "rawpy", "pandas", "sklearn", "mediapipe"] + sorted(
    os.path.basename(p)[:-3] for p in glob.glob(os.path.join(PLUGIN, "*.py")))
codigo = ("import sys, importlib; sys.path.insert(0, '.'); mal = []\n"
          f"for m in {modulos!r}:\n"
          "    try: importlib.import_module(m)\n"
          "    except BaseException as e: mal.append(f'{m}: {type(e).__name__}: {e}')\n"
          "print('\\n'.join(mal)); sys.exit(1 if mal else 0)")
paso("importar " + ", ".join(modulos), ["-c", codigo])

# 2. fotos en una carpeta con espacios, acentos y ñ (en Mac los nombres vienen en NFD)
base = tempfile.mkdtemp()
carpeta = os.path.join(base, "Entrega Diplomas Año 2026", "Señoras y niños")
os.makedirs(carpeta)
fotos = []
for i, p in enumerate(sorted(glob.glob(os.path.join(FOTOS, "*")))):
    destino = os.path.join(carpeta, f"Foto {i + 1} – acción{os.path.splitext(p)[1]}")
    shutil.copy(p, destino)
    fotos.append(destino)
print(f"{len(fotos)} fotos de prueba en {carpeta}")
if not fotos:
    fallas.append("no hay fotos de prueba")


def lista(nombre, filas):
    ruta = os.path.join(base, nombre)
    with open(ruta, "w", encoding="utf-8") as fh:
        for f in filas:
            fh.write("\t".join(str(x) for x in f) + "\n")
    return ruta


filas = [(i + 1, f, "") for i, f in enumerate(fotos)]
o = lambda n: os.path.join(base, n)

# 3. cada script como lo llama el plugin
paso("calidad.py medir (Rechazar fotos malas)", ["calidad.py", "medir", lista("cal.txt", filas), o("cal.tsv")], o("cal.tsv"), 2)
paso("rescatar.py buscar (La imagen dentro de la imagen)",
     ["rescatar.py", "buscar", lista("res.txt", filas), o("res.tsv"), "0.30"], o("res.tsv"))
paso("encuadre.py recortar (Encuadrar)",
     ["encuadre.py", "recortar", lista("enc.txt", [(n, f, "", 0, "", "") for n, f, _ in filas]), o("enc.tsv")], o("enc.tsv"))
paso("encuadre.py byn (Blanco y negro)",
     ["encuadre.py", "byn", lista("byn.txt", [(n, f, "", 0, "", "") for n, f, _ in filas]), o("byn.tsv")], o("byn.tsv"))
paso("cine.py medir (Estilo cine)", ["cine.py", "medir", lista("cine.txt", filas), o("cine.tsv")], o("cine.tsv"), 2)
paso("piel_balance.py (piel quemada)",
     ["piel_balance.py", lista("piel.txt", [(n, f, "escena1", 200) for n, f, _ in filas]), o("piel.tsv")], o("piel.tsv"))

print()
if fallas:
    print(f"FALLARON {len(fallas)}: " + "; ".join(fallas))
    sys.exit(1)
print("Todo anduvo en esta Mac.")
