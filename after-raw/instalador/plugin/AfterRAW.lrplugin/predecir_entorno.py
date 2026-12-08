"""Lightroom lanza Python sin APPDATA: suma la carpeta de paquetes del usuario (copia de predecir.py)."""
import os
import site
import sys


def sumar_paquetes_de_usuario():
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
