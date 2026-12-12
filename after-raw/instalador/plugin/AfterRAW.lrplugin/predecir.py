"""Lo usa el plugin de Lightroom (EditarComoJanos.lrplugin): predice los ajustes sin escribir XMP.

Uso:  python predecir.py <lista.txt> <salida.tsv> [--perfil janos4|graicard|aprendido] [--aprendido <carpeta>]
  lista.txt   una foto por linea: "<numero>\t<ruta>" (UTF-8)
  salida.tsv  encabezado + una linea por foto leida: "<numero>\t<ajuste>\t..."
              las fotos que no se pudieron leer (archivo roto o formato raro) no aparecen; los JPG si
  --perfil aprendido  usa lo aprendido de las ediciones del usuario (aprender.py) que esta en
                      --aprendido; si todavia no aprendio nada, edita como janos4
  Con servidor.json al lado (modo servidor, ver remoto.py) los ajustes los calcula el servidor y
  --aprendido es la carpeta donde esta la sesion del usuario.
"""
import argparse
import os
import site
import sys


def _sumar_paquetes_de_usuario():
    """Lightroom lanza Python sin APPDATA, y sin eso Python no ve los paquetes instalados con
    `pip install --user` (pandas, rawpy...). Se busca esa carpeta por otros caminos.
    No se usa con el Python propio que arma el instalador (un venv con todo adentro)."""
    if sys.prefix != sys.base_prefix:
        return ["(Python propio del plugin: no se buscan paquetes de usuario)"]
    version = f"Python{sys.version_info.major}{sys.version_info.minor}"
    bases = [os.environ.get("APPDATA"), os.path.join(os.path.expanduser("~"), "AppData", "Roaming")]
    exe = os.path.abspath(sys.executable)
    if "\\AppData\\" in exe:  # python instalado para el usuario: C:\Users\<u>\AppData\Local\Programs\...
        bases.append(exe.split("\\AppData\\")[0] + "\\AppData\\Roaming")
    carpetas = [os.path.join(b, "Python", version, "site-packages") for b in bases if b]
    import glob  # ultimo recurso: la carpeta de paquetes de cualquier usuario de esta PC
    carpetas += glob.glob(os.path.join(os.environ.get("SystemDrive", "C:") + "\\", "Users", "*",
                                       "AppData", "Roaming", "Python", version, "site-packages"))
    vistas = []
    for carpeta in carpetas:
        existe = os.path.isdir(carpeta)
        vistas.append(f"{carpeta} -> {'existe' if existe else 'no existe'}")
        if existe and carpeta not in sys.path:
            site.addsitedir(carpeta)
    return vistas


_buscadas = _sumar_paquetes_de_usuario()
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
try:
    from aplicar import PERFILES, predecir  # noqa: E402
except ImportError as e:
    print(f"No se pudo cargar el modelo: {e}\n\nPython usado: {sys.executable} ({sys.version.split()[0]})",
          "\nCarpetas de paquetes buscadas:", *_buscadas,
          "\nVariables: " + ", ".join(f"{k}={os.environ.get(k)}" for k in
                                     ("APPDATA", "USERPROFILE", "PYTHONHOME", "PYTHONPATH", "PYTHONNOUSERSITE")),
          sep="\n", file=sys.stderr)
    sys.exit(1)

AJUSTES = ["Temperature", "Tint", "Exposure2012", "Contrast2012", "Highlights2012",
           "Shadows2012", "Whites2012", "Blacks2012"]


def valor(nombre, v):
    return f"{v:.2f}" if nombre == "Exposure2012" else str(int(round(v)))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("lista")
    ap.add_argument("salida")
    # ademas de los de fabrica y "aprendido": "estilo:<id>", un estilo compartido (solo con servidor)
    ap.add_argument("--perfil", default="janos4")
    ap.add_argument("--aprendido", help="carpeta con lo aprendido (para --perfil aprendido)")
    a = ap.parse_args()

    numeros, rutas = [], []
    with open(a.lista, encoding="utf-8-sig") as fh:
        for linea in fh:
            linea = linea.rstrip("\r\n")
            if "\t" in linea:
                n, ruta = linea.split("\t", 1)
                numeros.append(n)
                rutas.append(ruta)
    num_de = {r: n for n, r in zip(numeros, rutas)}
    import remoto
    if remoto.config():  # modo servidor: los ajustes los calcula el servidor (ver remoto.py)
        try:
            resultado = remoto.predecir(rutas, a.perfil, a.aprendido)
        except remoto.Problema as e:
            print(f"ERROR	{e}")
            sys.exit(3)
    else:
        perfil = a.perfil if a.perfil in list(PERFILES) + ["aprendido"] else "janos4"
        resultado = predecir(rutas, perfil, aprendido=a.aprendido) if rutas else []

    tmp = a.salida + ".tmp"
    with open(tmp, "w", encoding="utf-8", newline="\n") as fh:
        columnas = [c for c in AJUSTES if resultado and c in resultado[0][1]]
        fh.write("numero\t" + "\t".join(columnas) + "\n")
        for ruta, vals in resultado:
            fh.write(num_de[ruta] + "\t" + "\t".join(valor(c, vals[c]) for c in columnas) + "\n")
    os.replace(tmp, a.salida)  # el plugin solo ve el archivo cuando esta completo
    print(f"{len(resultado)} de {len(rutas)} fotos con ajustes")


if __name__ == "__main__":
    main()
