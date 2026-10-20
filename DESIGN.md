# Design

Sistema visual de **toda la plataforma** de Fotos en vivo: portada pública (`.lp`), ingreso y registro (`.ct`), login del admin (`.login`), panel del fotógrafo y Plataforma (`.app`) y panel del cliente. Inspirado en apple.com: gris claro, blanco, tipografía de sistema grande y ajustada, un solo acento azul. Vive al final de `app/ui.css` («Panel con estilo Apple», «Inicio armado al estilo apple.com» y «Toda la web con estilo Apple»).

Fuera de este sistema: la galería del invitado (`/e/…`, con estilo por evento) y el cartel A5.

En la portada pública el fondo es blanco y las bandas de funciones y planes van sobre `#f5f5f7`; el cierre es un bloque negro. En el Inicio del panel, saludo centrado de hasta 64px, cifras de 56px sin cajas, eventos de a dos y «Nuevo evento» en un diálogo.

## Color

Estrategia: neutros más un acento. El color hace trabajo (acciones, estados), no decora.

| Token | Día | Noche | Uso |
|---|---|---|---|
| `--bg` / `--bg-2` | `#f5f5f7` | `#000000` | Fondo de la página y rellenos dentro de tarjetas |
| `--bg-3` | `#e8e8ed` | `#2c2c2e` | Etiquetas, barras, hover |
| `--card` | `#ffffff` | `#1c1c1e` | Tarjetas, menú del celular |
| `--fg` | `#1d1d1f` | `#f5f5f7` | Texto principal |
| `--fg-2` | `#424245` | `#d2d2d7` | Texto secundario fuerte |
| `--muted` | `#6e6e73` | `#98989d` | Bajadas, metadatos |
| `--line` | `rgba(0,0,0,.08)` | `rgba(255,255,255,.1)` | Hairlines entre filas |
| `--line-2` | `#d2d2d7` | `rgba(255,255,255,.18)` | Borde de campos |
| `--accent` / `--boton` | `#0071e3` | `#0071e3` | Botón principal, paso siguiente, selección |
| `--accent-txt` | `#0066cc` | `#2997ff` | Enlaces e íconos del menú |
| `--gris-btn` | `#e8e8ed` | `#2c2c2e` | Botón secundario, filtros |
| `--ok` | `#1d7f37` | `#30d158` | Visible, guardado, hecho |
| `--warn` | `#a64a00` | `#ff9f0a` | Por vencer, por imprimir |
| `--bad` | `#d70015` | `#ff453a` | Vencido, borrar, errores |
| `--live` | `#ff3b30` | `#ff453a` | Punto «en vivo» de la marca y badges |

Los logos de los estudios van siempre sobre blanco, también de noche.

## Tipografía

- Familia: sistema (`-apple-system`, SF Pro, Helvetica Neue, Segoe UI, system-ui). Sin fuentes web en el panel.
- Título de sección (`h1`): `clamp(30px, 4.2vw, 44px)`, 600, `letter-spacing: -0.025em`, `line-height: 1.08`. Celular: 28px.
- Subtítulo de bloque (`h2`): 21px, 600, `-0.015em`.
- Bajada (`.app-bajada`): 17px, gris `--muted`.
- Cuerpo: 15px, `line-height: 1.47`. Campos de formulario: 16px.
- Cifras: tabulares; las del resumen en 30px (24px en el celular).
- Marca: «Fotos en vivo» en sistema 17px 600 con el punto rojo `--live`.

## Formas y profundidad

- Tarjetas: radio 18px, sin borde, sombra mínima (`--sombra`); al pasar el mouse, `--sombra-alta` y `translateY(-2px)`.
- Rellenos internos (pasos, cifras, opciones): radio 14px sobre `--bg-2`.
- Botones: píldora (`border-radius: 980px`), alto mínimo 40px, 15px 500. Principal azul; secundario gris lleno; peligro transparente con borde rojo.
- Etiquetas: píldora gris llena, 12px 500, sin bordes ni mono; los estados tiñen texto y fondo.
- Campos: alto 44px, radio 12px, borde `--line-2`; foco con borde azul y anillo `--accent-soft` de 4px.

## Navegación

- Compu: menú lateral del color de la página, separado por un hairline. Íconos en azul; el ítem activo, relleno gris suave y semibold.
- Celular: barra de pestañas translúcida estilo iOS (`saturate(180%) blur(20px)`); la pestaña activa en azul, sin píldora. Hoja «Más» con radio 14px arriba.
- Filtros: control segmentado gris; el activo, invertido (texto claro sobre `--fg`).

## Movimiento

- Botones: `scale(.97)` en `:active`, 150ms ease-out `cubic-bezier(0.23, 1, 0.32, 1)`.
- Hover solo con mouse (`hover: hover` y `pointer: fine`).
- `prefers-reduced-motion`: sin elevación ni escala.
