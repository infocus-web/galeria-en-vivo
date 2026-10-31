# Arquitectura: Retrato Escolar (qué tomar de las funciones de Foco Escolar)

Esto no es un clon desde cero. Retrato Escolar (`D:\PROYECTOS\infocuschool\infocuschool`)
ya está en producción con ~213 rutas de API, 83 migraciones, 1 colegio, 337 familias
y 342 pedidos. Casi todo lo central que vende Foco Escolar ya existe.
Este plan cubre solo **lo que falta**, adaptado al stack y las costumbres actuales.

Fecha: 2026-10-30 · Fuente: `replica/recon.md`, `replica/features.csv`, estructura de la base leída en vivo (solo lectura) del proyecto de Supabase «Retrato Escolar».

## Lo que ya existe (no hay que construirlo)

| Foco Escolar | Retrato Escolar hoy | dónde |
| --- | --- | --- |
| Colegio + turnos + cursos | `colegios` (grados/divisiones/turnos jsonb), `codigos_seccion`, códigos de curso `GRADO6-ATM` | `servidor/nucleo/codigosCurso.ts` |
| Varios hijos por familia | `familias` 1-n `alumnos`, «sumar hijo» | `servidor/familias/sumarHijo.ts` |
| Encargar la carpeta + copias extra | `pedidos` (tipo_kit, carpetas_impresas, copias_extras) | `servidor/pagos/crearPedido.ts` |
| Tarjetas Muestra (elige la familia) | `pedidos.fotos_seleccionadas`, `seleccion_confirmada_at`, lupa sobre las muestras | `CambiarFotosPedido.tsx`, `PrepararLupa` |
| Mercado Pago / tarjeta / transferencia | MP + Nave + transferencia con comprobante y vencimiento | `servidor/pagos/*` |
| Estado de entrega | `estado_lab`, `fecha_envio_listo_retiro`, `fecha_entregado`, `numero_sobre` | panel del laboratorio |
| Descarga digital | HD por link/zip, reintentos por cron | `servidor/entrega/*` |
| Galería de egresados | módulo de eventos `ev_*` | `api/eventos.ts` |
| Panel del colegio con fechas | `colegios_panel` (fechas de toma / cierre de pedidos / entrega, **una por colegio**) | `servidor/colegio/panelColegio.ts` |
| Envíos de mail masivos | `envios_email*`, `avisos_fotos_curso` (fotos listas por curso) | `servidor/panel/emailsFamilias.ts`, `avisosFotos.ts` |

Además, varias cosas que Foco **no** muestra: buscador por rostro, mesa de ayuda con IA,
pedidos de fotos faltantes, foto de hermanos, encuesta, descuentos, convenio y liquidación
con los colegios.

## Lo que falta (alcance de este plan)

1. **Fecha por curso con reprogramación** (F03): hoy hay una sola fecha por colegio.
2. **Panel de la familia** (S08): una pantalla con cada hijo y su fecha, pedido, pago y entrega. Hoy el portal es una ventana pensada para comprar.
3. **Recordatorios automáticos con tope**: fecha confirmada, reprogramada, día previo, listo para retirar. Primero por mail, después por WhatsApp.
4. **Efectivo en sobre**: opcional, es una decisión del negocio (ver «Decisiones»).

No se adopta a propósito: **el ingreso con Google**. Retrato usa código de familia + link,
que les cuesta menos a las familias que no usan Gmail y ya funciona con 337 familias. El
argumento de Foco («sin registros complicados») vale igual para nuestro método.

## Stack

Sin cambios. Todo lo nuevo usa lo que ya está.

| capa | elección | por qué |
| --- | --- | --- |
| web | Vite + React 19 (SPA) | es la app actual; el panel de la familia es un componente más |
| API | Express en `servidor/` montado en `server.ts` → función de Vercel `api/index.ts` | un router por módulo, como ya se hace |
| base de datos | Postgres de Supabase (proyecto «Retrato Escolar») | una sola base; migraciones que solo agregan |
| acceso | RLS activado sin políticas + controles en cada ruta de Express (service role) | igual que `alumnos`, `colegios`, `colegios_panel` |
| mail | Resend | ya se usa para pedidos, mesa de ayuda y envíos masivos |
| WhatsApp | **API de WhatsApp Cloud (Meta)**, oficial, con número propio y plantillas aprobadas | es la única forma legal de mandar mensajes automáticos; los links wa.me no sirven para esto |
| tareas programadas | pg_cron → `/api/cron/*` con el secreto que ya existe (`tareas_programadas_secreto`) | así ya corren `conciliar-pagos` y `recordar-pagos-pendientes` |
| hosting | Vercel | ya está |

## Base de datos

Tablas nuevas: **3** (`fechas_toma_curso`, `fechas_toma_cambios`, `avisos_familia`) + columnas en `familias` y `pedidos`.
Acceso: RLS sin políticas; controla Express. SQL completo en [`schema.sql`](schema.sql).

Decisiones clave:
- `fechas_toma_curso` única por `(colegio_id, codigo_curso)`: una fecha vigente por curso; el historial va a `fechas_toma_cambios`.
- `colegios_panel.fecha_toma_fotos` queda como **fecha por defecto** del colegio: si un curso no tiene fila propia, hereda esa. No hay que migrar datos y no se rompe nada.
- `avisos_familia.clave_envio unique`: el mismo aviso nunca sale dos veces, aunque el cron o el admin repitan.
- El tope de 3 mensajes se controla **al enviar** y se guarda en `configuracion` (antes de usarla, revisar que esa tabla funcione como clave/valor).
- `on delete`: todo lo que pertenece a una familia o colegio es `cascade`; las referencias a alumno/pedido/fecha en el registro de avisos son `set null` (el historial se conserva).

## API

Todo en `servidor/`, un router nuevo por módulo, montado en `server.ts`.

### F03 Fecha por curso / reprogramación — `servidor/panel/fechasCurso.ts`

| método ruta | hace | quién | entrada | salida | recorrido |
| --- | --- | --- | --- | --- | --- |
| GET `/api/admin/fechas-curso?colegio=` | lista los cursos con su fecha (propia o heredada) y estado | admin | colegio_id | `[{codigo_curso, fecha, estado, fecha_anterior, heredada}]` | F08 |
| PUT `/api/admin/fechas-curso` | crea o cambia una o varias fechas; si cambia: `fecha_anterior`, +1 reprogramación, fila en `fechas_toma_cambios`, encola `fecha_reprogramada` | admin | `{colegio_id, cursos[], fecha, franja?, motivo?}` | filas actualizadas + avisos encolados | F03, F08 |
| POST `/api/admin/fechas-curso/confirmar` | marca confirmada y encola `fecha_confirmada` para cada familia del curso | admin | `{colegio_id, cursos[]}` | cantidad encolada | F01 |
| GET `/api/colegio/fechas-curso` | lo mismo, solo lectura, para el panel del colegio | colegio (PIN) | — | lista | F08 |

### Panel de la familia — `servidor/familias/panelFamilia.ts`

| método ruta | hace | quién | entrada | salida | recorrido |
| --- | --- | --- | --- | --- | --- |
| GET `/api/familias/panel` | por hijo: curso, fecha (+ la anterior si se reprogramó), pedido, estado de pago, estado de entrega, avisos enviados | familia (misma sesión/código que el portal) | — | `{familia, alumnos:[{…, fecha, pedido, pago, entrega}]}` | S08, F01–F07 |
| PATCH `/api/familias/avisos` | activa o desactiva mail/WhatsApp, registra el consentimiento de WhatsApp, da de baja | familia | `{email?, whatsapp?, baja?}` | preferencias | S12 |

### Recordatorios — `servidor/familias/avisos.ts`

| método ruta | hace | quién | entrada | salida | recorrido |
| --- | --- | --- | --- | --- | --- |
| GET `/api/admin/avisos?estado=&colegio=` | cola y registro de avisos, con errores | admin | filtros | lista | — |
| POST `/api/admin/avisos/:id/reintentar` | vuelve un `fallido` a `pendiente` | admin | — | fila | — |
| ALL `/api/cron/enviar-avisos` | toma los pendientes con `enviar_desde <= now()`, aplica tope y bajas, manda por Resend / WhatsApp, guarda el resultado | pg_cron (secreto) | — | `{enviados, omitidos, fallidos}` | F01, F03, F07 |
| ALL `/api/cron/programar-dia-previo` | encola `dia_previo` para los cursos con fecha mañana | pg_cron (secreto) | — | cantidad encolada | F01 |

Enganche con código existente: cuando el laboratorio marca un pedido **listo para retirar**
(`fecha_envio_listo_retiro`), encolar `listo_retiro` (F07). Hoy ese paso ya manda un mail:
unificarlo para que no salga dos veces.

### Efectivo (solo si se decide) — en `servidor/panel/pedidos.ts`

| método ruta | hace | quién | entrada | salida | recorrido |
| --- | --- | --- | --- | --- | --- |
| POST `/api/admin/pedidos/:id/efectivo-recibido` | marca el sobre recibido → pedido `pagado` | admin | `{numero_sobre?}` | pedido | F01 efectivo |
| GET `/api/admin/efectivo-pendiente?colegio=&curso=` | lista de sobres a cobrar por curso | admin | filtros | lista | — |

**Webhooks que entran:** WhatsApp Cloud API → `POST /api/webhooks/whatsapp` (estado de entrega +
respuestas «BAJA»), con control de firma `X-Hub-Signature-256`. Mercado Pago/Nave: sin cambios.
**Webhooks que salen:** ninguno.
**Tareas programadas:** `enviar-avisos` cada 10 min (solo de 8 a 21 h, hora argentina) · `programar-dia-previo` todos los días a las 17:00 (hora argentina).

Total de rutas: **10** nuevas (8 + 2 si entra el efectivo) + 2 tareas programadas + 1 webhook.

## Lo que puede salir mal

- **Husos horarios:** las fechas son `date` (sin hora), así que «el día previo» se calcula en `America/Argentina/Buenos_Aires`, no en UTC. pg_cron corre en UTC: 17:00 de Argentina = 20:00 UTC. Argentina no tiene horario de verano, pero no hay que fijar la diferencia a mano: usar `at time zone`.
- **Que nada salga dos veces:** `clave_envio unique` + `insert … on conflict do nothing`. El cron marca `enviando` antes de mandar (`update … where estado='pendiente' returning`) para que dos corridas no tomen la misma fila. Los webhooks de WhatsApp llegan repetidos: actualizar por `proveedor_id`, nunca insertar.
- **Cambios al mismo tiempo:** el admin cambia una fecha dos veces en un minuto → dos `fecha_reprogramada` encoladas. Solución: la clave incluye la fecha nueva y, al encolar una nueva, se cancela la pendiente anterior del mismo curso (`estado='cancelado'`).
- **El tope de «3 mensajes»:** con 4 tipos de aviso (confirmada, reprogramada, día previo, lista) el tope deja uno afuera. Hay que decidir la prioridad. Sugerencia: «lista para retirar» y «día previo» nunca se cortan, «reprogramada» sale siempre, y «confirmada» es la primera que se cae. Foco promete 3 y describe 4; no repetir el error: prometer lo que el código hace.
- **WhatsApp:** hace falta una cuenta de Meta Business verificada, un número propio (no el de la app de WhatsApp personal), plantillas **aprobadas de antemano** (categoría utilidad) y el consentimiento explícito de la familia. Cada mensaje cuesta plata (conversación de utilidad en Argentina). Sin plantillas aprobadas, WhatsApp no puede salir: por eso va después del mail.
- **Que los mails no caigan en spam:** hoy ya se hace un envío a 337 familias con Resend; mantener el mismo dominio y el mismo límite de `envios_email_diarios`.
- **Varios colegios:** todo filtra por `colegio_id`; hoy hay 1 colegio, pero ni el panel ni el cron tienen que suponerlo.
- **Datos personales / Ley 25.326:** consentimiento de WhatsApp con fecha (`whatsapp_optin_at`), baja con una sola palabra, y el registro de avisos se borra junto con la familia (`on delete cascade`).
- **Producción:** `main` se publica con familias reales. Solo migraciones que agregan; probar el cron con `enviar_desde` en el futuro o con un colegio de prueba antes de activarlo.

## Decisiones para vos

1. **Efectivo en sobre:** Foco lo ofrece. Retrato hoy es 100 % digital (MP/Nave/transferencia), y eso es un argumento para los colegios («el colegio no toca plata»). Sugerencia: **no sumarlo**; dejar el SQL listo por las dudas.
2. **WhatsApp sí o no:** cuesta configurarlo (Meta) y se paga por mensaje. Sugerencia: primero recordatorios por mail (1 o 2 días de trabajo), medir, y después activar WhatsApp.
3. **Foto del primer día (1er grado):** no está planeada; es un servicio de temporada, no una función.

## Orden de construcción

1. **Primera versión de punta a punta: fecha por curso → aviso por mail → panel de la familia** (F03 completo, sin pulir)
   - tablas: `fechas_toma_curso`, `fechas_toma_cambios`, `avisos_familia`, columnas en `familias`
   - rutas: GET/PUT `/api/admin/fechas-curso`, GET `/api/familias/panel`, `/api/cron/enviar-avisos` (solo mail)
   - pantallas: tabla de fechas por curso en el admin, S08 mínima (fecha + «antes: …»)
   - demuestra: reprogramar un curso → la familia lo ve en el panel y recibe 1 mail, nunca 2.
2. **Imprescindibles**
   - panel S08 completo: pedido, pago y entrega por hijo (datos que ya están en `pedidos`)
   - `fecha_confirmada` + `dia_previo` (cron) + `listo_retiro` (enganche desde el laboratorio, unificado con el mail actual)
   - tope por alumno + registro en el admin (`GET /api/admin/avisos`, reintentar)
   - el panel del colegio muestra las fechas por curso
3. **Importantes**
   - API de WhatsApp Cloud: plantillas, consentimiento en S12, webhook, envío por canal desde el cron
   - preferencias de mail/WhatsApp y baja desde el panel
4. **Opcionales / a decidir:** efectivo en sobre, inscripción al primer día, guías y calculadoras para el sitio.
5. **Arreglos de replica-entrepreneur** (cuando se corra): de qué se quejan las familias de Foco.

## Resumen

Stack: el actual (Vite+React, Express en Vercel, Supabase, Resend, MP/Nave) + API de WhatsApp Cloud.
Tablas: 3 nuevas + 6 columnas. Rutas: 10 nuevas (8 sin efectivo) + 2 tareas programadas + 1 webhook.
Lo más riesgoso: (1) WhatsApp (aprobación de Meta, costo, consentimiento), (2) no mandar avisos repetidos ni romper el tope con 4 tipos de mensaje, (3) unificar con el mail de «listo para retirar» que ya existe, en producción.
