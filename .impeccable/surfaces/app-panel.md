---
version: 1
slug: "app-panel"
primary_target: "app/panel"
related_targets: ["components/panel"]
---

Scope: todo el panel del fotógrafo y la sección Plataforma (app/panel/*, components/panel/*), marco .app. Modo: Operate.
Audiencia: fotógrafos de eventos en Argentina, compu en el estudio y celular en el salón. Tarea: crear eventos, subir fotos en vivo, ver ventas y pedidos; admin: fotógrafos y comisiones.
Restricciones: contenido y funciones intactos; marca «Fotos en vivo» con punto rojo; modo día y noche; la página pública (.lp), el ingreso (.ct) y la galería del invitado quedan fuera.

## Direction contract
THESIS: El panel se siente como un producto de Apple: tipografía de sistema grande y ajustada, mucho aire y superficies que no compiten con las fotos. Rechaza el tablero de métricas con bordes y colores por todos lados.
OWN-WORLD: Fondo gris claro #f5f5f7 (noche: negro #000), tarjetas blancas sin borde con radio 18 px (noche #1c1c1e), texto #1d1d1f / gris #6e6e73, un solo acento azul #0071e3 para acciones y enlaces, botones píldora azules y secundarios grises, etiquetas en gris lleno sin mono, barra inferior translúcida estilo iOS en el celular.
STORY: El fotógrafo entiende de un vistazo qué pasa con sus eventos y qué hacer después; lo importante es grande, lo secundario es gris.
FIRST VIEWPORT: Menú lateral gris sin bordes con la marca en SF semibold y el punto rojo; título de sección de 40 px; resumen en números grandes; tarjetas de eventos con portada; acción principal en píldora azul arriba a la derecha.
FORM: dirección fijada por el usuario (estilo apple.com/la); sin sorteo de conceptos; build code-led sin generación de imágenes.
FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
