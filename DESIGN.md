# Design

Sistema visual de **toda la plataforma** de Fotos en vivo: portada pública (`.lp`), ingreso y registro (`.ct`), login del admin (`.login`), panel del fotógrafo y Plataforma (`.app`) y panel del cliente. Copia el estilo de la web que armó el usuario en Google AI Studio («fotos-en-vivo-_-fotografía-profesional»): negro zinc, un solo acento ámbar, titulares serif. Vive al final de `app/ui.css` («Estilo de la web de AI Studio»). La estructura del Inicio del panel (`.ap`: saludo centrado, cifras, eventos de a dos, Nuevo evento en diálogo) está justo antes.

Fuera de este sistema: la galería del invitado (`/e/…`, con estilo por evento) y el cartel A5.

## Modo

Noche es el modo por defecto (`app/layout.tsx` pone `data-modo="noche"` salvo que el usuario haya elegido Día). Día es la variante clara.

## Color

| Token | Noche (defecto) | Día | Uso |
|---|---|---|---|
| `--bg` | `#09090b` | `#fafafa` | Fondo |
| `--card` | `rgba(23,23,23,.3)` sobre `#09090b` | `#ffffff` | Tarjetas |
| `--bg-3` | `#171717` | `#e4e4e7` | Rellenos, campos |
| `--fg` | `#f4f4f5` | `#18181b` | Texto principal |
| `--fg-2` | `#d4d4d4` | `#3f3f46` | Texto secundario |
| `--muted` | `#a3a3a3` | `#71717a` | Metadatos |
| `--line` | `rgba(38,38,38,.8)` | `#e4e4e7` | Bordes (neutral-800) |
| `--accent` / `--boton` | `#fbbf24` | `#fbbf24` | Botón principal, activo, selección |
| `--accent-txt` | `#fbbf24` | `#b45309` | Enlaces y textos en ámbar |
| `--live` | `#ef4444` | `#ef4444` | Punto «en vivo» (pulsa) |

## Tipografía

- Titulares (`h1`–`h3`, marca): **Playfair Display** 500; la marca en mayúsculas con `letter-spacing: .08em`.
- Texto: **Plus Jakarta Sans**; bajadas en 300.
- Cifras técnicas, etiquetas y montos: **JetBrains Mono**.
- Etiquetas de formulario, botones y filtros del menú: 11–12px, 600, mayúsculas, `letter-spacing: .06–.08em`.

## Formas

- Botones: radio 8px, mayúsculas; principal ámbar con texto negro y brillo `0 10px 25px -6px rgba(251,191,36,.2)`; secundario neutral-900 con borde neutral-800.
- Tarjetas: radio 16px, borde neutral-800, sin sombra; al pasar el mouse, sombra grande y la foto escala 1.05.
- Campos: radio 8px, fondo neutral-900, borde neutral-800, foco con borde ámbar.
- Filtros: barra de pestañas (contenedor radio 16px, pestañas radio 12px); la activa en gris elevado.
- Fondo de la portada con dos halos difusos (ámbar y azul) detrás del titular.
