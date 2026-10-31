# Mapa de reconocimiento: Foco Escolar (web, pensada para el celular)

Alcance: el sistema que usan las familias para la foto escolar: elegir el colegio y entrar,
encargar la carpeta anual antes del día de la foto, el panel de la familia («Mi Foco»),
elegir la foto entre varias tomas («Tarjetas Muestra»), la descarga digital, la galería de
egresados y los recordatorios automáticos («Foco Aviso»). Además, el panel interno que tiene
que existir para alimentar todo eso (deducido, nunca visto).
Este alcance lo propuso Claude y vos lo aprobaste.
Para: Infocus Producciones / Retrato Escolar, como mejora de su propia plataforma escolar.
Fecha: 2026-10-30

Método: solo páginas públicas, leídas de a una en el navegador. La plataforma de cada
colegio está detrás de un ingreso con Google, en un subdominio (`colegios.focoescolar.com`).
Esa parte **no** se abrió: sin ingresar, sin cuenta, sin capturar llamadas de red. Todo lo
que se sabe de las pantallas privadas sale de las maquetas y los textos de sus páginas
públicas, y está marcado así. No se guardaron capturas: `replica/screens/` está vacía (ver
«Lo que falta»).

## Fuentes

| # | fuente | URL | notas |
| --- | --- | --- | --- |
| 1 | inicio + buscador de colegio | https://www.focoescolar.com/ | proceso en 6 pasos, lista de 18 colegios (cada turno es una entrada aparte) |
| 2 | Sistema Foco | https://www.focoescolar.com/sistema-foco/ | dos modalidades: Tradicional y Tarjetas Muestra; flujo en 5 pasos; preguntas frecuentes |
| 3 | Mi Foco (panel de la familia) | https://www.focoescolar.com/panel-para-familias/ | maqueta detallada del panel: varios hijos, fechas, reprogramación, estados de pago |
| 4 | Foco Aviso | https://www.focoescolar.com/foco-aviso/ | recordatorios por mail y WhatsApp, máximo 3 mensajes, textos de los mensajes |
| 5 | Ingresar | https://www.focoescolar.com/ingresar/ | elegir colegio → ingreso con Google; lista las 4 cosas que se pueden hacer |
| 6 | Acceso a fotos 2026 | https://www.focoescolar.com/fotografia-escolar-anual/ | 4 tarjetas: primer día, carpeta, descarga digital, egresados |
| 7 | Recursos para familias | https://www.focoescolar.com/recursos-para-familias/ | 7 guías + calculadora «¿cuántos primeros días le quedan?» |
| 8 | Recursos para instituciones | https://www.focoescolar.com/recursos-para-instituciones/ | 5 guías para directivos + selector «¿cuál es tu situación?» |
| 9 | Fotos de egresados | https://www.focoescolar.com/fotos-de-egresados/ | guía larga para buscadores, rangos de precio de sesiones de egresados |
| – | sin leer todavía | /proceso/, /galeria/, términos y privacidad | el pie de página no enlaza términos de uso |
| – | no disponible | ficha en tiendas de apps, API pública, cuenta propia | es solo web, no tiene API pública y no tenés cuenta ahí |

Términos: el sitio público no enlaza términos de uso. Como no tenés cuenta, nada de esto
depende de términos de una cuenta. Seguimos solo con fuentes públicas.

## Lo central (lo que la gente paga)

La familia recibe un link del colegio, entra con Google, encarga y paga la carpeta (o elige
la mejor foto entre varias tomas) desde el celular, y le avisan solo para que no se le pase
el día de la foto. El colegio nunca toca plata ni listas.

## Pantallas

Pública = vista. Privada = conocida solo por sus maquetas (confianza media) o deducida (suposición).

| ID | pantalla | ruta / cómo se llega | para qué | componentes clave | estados vistos |
| --- | --- | --- | --- | --- | --- |
| S01 | Inicio + buscador de colegio | `/` | presentación + «Buscá tu colegio» | portada, selector de colegio, proceso en 6 pasos, muestras, botón de WhatsApp | con datos |
| S02 | Ingresar | `/ingresar/` | elegir colegio e ir a su plataforma | selector de colegio, «Continuar», ventana con un segundo selector («Cargando colegios…»), aviso de Google | con datos, cargando |
| S03 | Ingreso con Google | después de S02 | cuenta de la familia | OAuth de Google | no vista |
| S04 | «¿Qué necesitás hoy?» | `/fotografia-escolar-anual/` (y seguramente dentro de la plataforma) | llevar a la familia a lo que tiene que hacer | 4 tarjetas numeradas con botón | con datos |
| S05 | Inscripción al primer día | tarjeta 01 de S04 (privada) | anotar a un alumno de 1er grado para la foto del primer día | formulario: alumno, turno, división | **no vista** (suposición) |
| S06 | Encargar la carpeta | tarjeta 02 de S04 (privada) | identificar al alumno y encargar un paquete + copias extra | formulario del alumno, elección de paquete, extras (abuelos), medio de pago | **no vista** (suposición) |
| S07 | Pago | desde S06 | pagar con Mercado Pago / tarjeta / transferencia, o elegir efectivo | checkout de MP, instrucciones para efectivo | **no vista** (suposición) |
| S08 | Mi Foco: panel de la familia | dentro de la plataforma del colegio | todo por hijo: fecha, turno, cantidad, pago, entrega, avisos | encabezado de la familia, tarjeta por hijo, fecha con «Reprogramada (antes: …)», tarjeta de pago (Acreditado / Efectivo $ + «sobre cerrado»), estado de entrega, estado de Foco Aviso, tarjeta «próxima fecha» en el celular | con datos, reprogramada, pagado en línea, efectivo pendiente (según la maqueta) |
| S09 | Tarjeta muestra: elegir la foto | privada, después del día de la foto | elegir una de varias tomas por alumno | grilla de opciones, elegir, confirmar | **no vista** (media: la describen en Sistema Foco) |
| S10 | Descarga digital con código | tarjeta 03 de S04 | bajar el archivo digital con el código que viene dentro de la carpeta impresa | campo de código, descarga | **no vista** (suposición) |
| S11 | Galería de egresados | tarjeta 04 de S04 | elegir fotos de egresados para descargar o imprimir | galería, selección, carrito | **no vista** (suposición) |
| S12 | Alta en Foco Aviso | «Registrate en tu colegio» | sumarse a los recordatorios (mail / WhatsApp) | datos de contacto, canal | **no vista** (suposición, puede ser parte de S03/S06) |
| S13 | Páginas de contenido | `/sistema-foco/`, `/recursos-…/`, guías | buscadores + confianza para colegios y familias | artículos, preguntas frecuentes desplegables, selector de situación, calculadora de etapas | con datos |
| S14 | Panel interno (fotógrafo) | no público | colegios, cursos, fechas, alumnos, pedidos por curso, entregas, mensajes | — | **no vista** (suposición, tiene que existir) |

## Recorridos

```
F01 La familia encarga la carpeta antes del día de la foto (Tradicional)
    mensaje del colegio -> S02 elige colegio -> S03 Google -> S04 -> S06 identifica al alumno + paquete -> S07 paga -> S08 muestra «Acreditado»
    toques en el camino feliz: ~9 (colegio, continuar, Google x2, tarjeta, formulario ~3, pagar)
    casos borde: familia con 2 o más hijos en distintos cursos/turnos; paga en efectivo (el panel muestra el monto + «sobre cerrado»);
                 colegio con dos turnos que figuran como dos colegios; la familia elige el colegio equivocado

F02 La familia elige la foto (Tarjetas Muestra)
    día de la foto (varias tomas) -> aviso -> S08 -> S09 elige una por hijo -> S07 paga -> descarga incluida
    toques en el camino feliz: ~6
    casos borde: alumno ausente el día de la foto (segunda jornada / montaje en la grupal); la familia nunca elige; elige fuera de plazo

F03 Se reprograma la fecha
    el panel interno cambia la fecha del curso -> aviso 2 -> S08 muestra la fecha nueva + «antes: dd/mm»
    casos borde: reprogramada dos veces (¿se ve solo un «antes»?); la familia ya pagó en efectivo

F04 Descarga digital desde la carpeta impresa
    tarjeta 03 de S04 -> S10 ingresa el código -> descarga
    casos borde: código equivocado o ya usado, código perdido, hermanos con dos códigos

F05 Selección de egresados
    tarjeta 04 de S04 -> S11 elige fotos -> digital o impresa -> S07
    casos borde: colegio cuyo acto no cubrieron («si cubrimos el acto»)

F06 Inscripción al primer día (solo 1er grado)
    tarjeta 01 de S04 -> S05 formulario (turno, división) -> confirmación
    casos borde: alumno que no está en 1er grado

F07 La carpeta llega al colegio
    el panel interno marca el curso como entregado -> aviso 3 -> S08 entrega = lista, retirar en el colegio
    casos borde: el alumno faltó el día de la entrega (el texto dice que la carpeta lo espera en el colegio)

F08 El fotógrafo da de alta un colegio (deducido)
    S14 crea colegio + turnos -> cursos con fecha -> manda el link al colegio -> sigue los pedidos por curso
```

Número a superar: F01 en ~9 toques, con ingreso por Google.

Contradicción en sus propios textos, útil para nosotros: Foco Aviso dice que los 3 mensajes
son «fecha confirmada / reprogramada / carpeta lista», mientras que la página del panel dice
«fecha confirmada / reprogramada / día previo». También describen un cuarto mensaje,
«la carpeta llegó al colegio». Así que la promesa de «máximo 3 mensajes» no termina de cerrar.

## Componentes

| componente | variantes | estados | se usa en |
| --- | --- | --- | --- |
| Selector de colegio | selector simple, selector en ventana | normal, cargando («Cargando colegios…»), elegido | S01, S02 |
| Tarjeta grande de tarea | numeradas 01–04, con ícono/número | normal, ¿desactivada? (primer día = solo 1er grado) | S04 |
| Tarjeta de hijo | una por alumno | programada, reprogramada (muestra la fecha anterior), confirmada | S08 |
| Tarjeta de pago | en línea / efectivo | Acreditado ✓, Efectivo pendiente con monto + instrucciones | S08 |
| Etiqueta de estado | ACTUALIZADO, ACREDITADO, EFECTIVO, ATENCIÓN, Confirmada, En preparación, Activo | — | S08 |
| Fila de resumen del pedido | Fecha / Turno / Cant. / Pago / Entrega | — | S08 |
| Grilla de opciones de foto | n tomas por alumno | sin elegir, elegida, confirmada | S09 |
| Campo de código | — | vacío, inválido, válido | S10 |
| Preguntas frecuentes desplegables | — | cerrada, abierta | S13, S08 (página pública) |
| Botón de WhatsApp | flotante, en línea | — | todas las páginas públicas |
| Franja de palabras en movimiento | palabras que se repiten | animada | S01, S08, Aviso |
| Ayudas interactivas | selector de situación, calculadora de etapas, lista de control | — | S13 |

## Modelo de datos deducido

```
Colegio      id, nombre, turno (mañana | tarde), nivel (jardín | primaria | secundaria), activo, slug/subdominio
             evidencia: los selectores de S01/S02 listan cada turno como un colegio aparte
             confianza: alta (que los turnos van separados), media para el resto

Curso        id, colegio_id, grado, división, turno, fecha_foto, fecha_foto_anterior, estado_entrega
             evidencia: S08 «3°C · Tarde · 26/03 · Reprogramada (antes: 16/03)», aviso 3
             confianza: alta

Familia      id, email_cuenta_google, nombre, teléfono (WhatsApp), canal_aviso (mail | whatsapp), aviso_activo
             evidencia: aviso de Google en S02, S08 «Familia García», Aviso «por mail o WhatsApp», «FOCO AVISO Activo»
             confianza: alta

Alumno       id, familia_id, curso_id, nombre, apellido
             evidencia: S08 «Alumno 1 / Alumno 2», formulario de primer día (F06)
             confianza: alta

Producto     id, tipo (carpeta | mural | copia adicional | digital | paquete egresados), precio, temporada
             evidencia: S04 «carpetas, murales y copias adicionales, y también la descarga digital»
             confianza: media

Pedido       id, alumno_id, ítems, cantidad, monto, medio_pago (mercado_pago | tarjeta | transferencia | efectivo),
             estado_pago (pendiente | acreditado), estado_entrega (en preparación | en el colegio | entregado)
             evidencia: S08 «Cant. 3 fotos», «$45.000 Acreditado», «Efectivo $15.000», «ENTREGA En preparación»
             confianza: alta

Toma         id, alumno_id, curso_id, archivo, elegida_por_fotógrafo
             evidencia: Sistema Foco «varias tomas por alumno», Tradicional = elige el fotógrafo
             confianza: media

Elección     alumno_id, toma_id, elegida_en
             evidencia: Tarjetas Muestra «la familia elige»
             confianza: media

CódigoDescarga  código, pedido_id/alumno_id, usado_en
             evidencia: tarjeta 03 de S04 «el código que vino adentro»
             confianza: media

Aviso        id, familia_id, tipo (fecha_confirmada | reprogramada | día_previo | lista), canal, enviado_en
             evidencia: página de Foco Aviso, preguntas frecuentes de S08
             confianza: alta

GaleríaEgresados  id, colegio_id, año, fotos; PedidoEgresados (digital | impresa)
             evidencia: tarjeta 04 de S04
             confianza: media (la estructura es suposición)
```

Relaciones: Colegio 1-n Curso, Curso 1-n Alumno, Familia 1-n Alumno,
Alumno 1-n Pedido, Alumno 1-n Toma, Alumno 0-1 Elección, Pedido 0-1 CódigoDescarga,
Familia 1-n Aviso, Colegio 1-n GaleríaEgresados.

## Lista de funciones

Ver `features.csv`. Imprescindibles: 13, importantes: 11, opcionales: 8, fuera: 6.

## Fuera de alcance (no se puede o no se debe copiar)

- Sus nombres y su marca: «Foco», «Sistema FOCO», «Mi Foco», «Foco Aviso», la sigla F-O-C-O, el logo, los colores.
- Sus textos, guías, artículos, testimonios y estadísticas (por ejemplo «7 de cada 10 familias» no tiene fuente). Escribí los tuyos.
- Sus colegios clientes, la relación con esos colegios y sus fotos. Son de ellos.
- Su historia de «25 años» y su servicio presencial (estudio móvil, regalos a docentes): eso es el negocio, no el software.

## Tamaño

Pantallas 14 (8 no vistas), recorridos 8, entidades 11.
Lo difícil:
1. Asignar cada toma al alumno correcto, con hermanos y ausentes, sin cruzar datos entre alumnos.
2. Recordatorios por WhatsApp: API de WhatsApp Business, plantillas aprobadas y consentimiento. El mail es fácil, WhatsApp no.
3. Pagos mixtos: Mercado Pago en línea más efectivo en el colegio, y controlar qué pedidos en efectivo se cobraron de verdad.
Tamaño: **M** (algunas semanas). Menos si Retrato Escolar ya tiene colegios, cursos y Mercado Pago.

## Lo que falta

- No hay capturas de referencia en `replica/screens/` (la herramienta del navegador de acá no guarda archivos). Sacalas a mano, o corré la skill de nuevo con Playwright.
- Las pantallas privadas (S05–S12, S14) se conocen solo por maquetas. Si alguien de Infocus es familia en uno de sus colegios, verlo desde su propia cuenta completaría esto. Sería su cuenta y su decisión, no la nuestra.
- No se leyeron `/proceso/` ni `/galeria/`.
- Todavía no se comparó con lo que ya hace Retrato Escolar (D:\PROYECTOS\infocuschool). Varias filas pueden estar ya en `yes` ahí.
