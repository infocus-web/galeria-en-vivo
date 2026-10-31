-- Retrato Escolar: lo que suma el relevamiento de Foco Escolar sobre la base actual.
-- Es una propuesta. NO está aplicada. Solo agrega: no borra nada ni cambia tipos (producción tiene datos reales).
-- Entra como migración de infocuschool (supabase/migrations/2026MMDDhhmmss_fechas_curso_y_avisos.sql).
--
-- Acceso, igual que el resto de la base: RLS activado y sin políticas → anon/authenticated
-- no ven nada; Express (servidor/) lee y escribe con la service role y controla en cada
-- ruta quién pregunta (familia por código/sesión, admin por sesión, colegio por PIN).
--
-- Costumbres de la base que se mantienen acá:
--   colegio_id → uuid de colegios (alumnos/fotos lo guardan como texto; las tablas nuevas usan uuid con FK)
--   codigo_curso → 'GRADO6-ATM' (servidor/nucleo/codigosCurso.ts)
--   montos en pesos numeric (pedidos.total); acá no hay columnas de plata nuevas.

-- ─────────────────────────────────────────────────────────────
-- 1. Fecha de toma por curso, con reprogramación (F03, S08)
--    Hoy solo existe colegios_panel.fecha_toma_fotos: una fecha por colegio.
-- ─────────────────────────────────────────────────────────────
create table if not exists public.fechas_toma_curso (
  id            uuid primary key default gen_random_uuid(),
  colegio_id    uuid not null references public.colegios(id) on delete cascade,
  codigo_curso  text not null,
  fecha         date not null,
  franja        text,                                   -- '9 a 11 h', opcional
  estado        text not null default 'confirmada'
                check (estado in ('a_confirmar','confirmada','reprogramada','realizada','suspendida')),
  fecha_anterior date,                                  -- la última antes del cambio: «antes: 16/03»
  veces_reprogramada integer not null default 0,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint fechas_toma_curso_unico unique (colegio_id, codigo_curso)
);
create index if not exists fechas_toma_curso_fecha_idx on public.fechas_toma_curso (fecha);
alter table public.fechas_toma_curso enable row level security;

-- Historial completo (una fila por cambio). El panel muestra solo la última fecha_anterior;
-- esto es para el admin y para responder «a mí me dijeron el 16».
create table if not exists public.fechas_toma_cambios (
  id             uuid primary key default gen_random_uuid(),
  fecha_toma_id  uuid not null references public.fechas_toma_curso(id) on delete cascade,
  fecha_anterior date,
  fecha_nueva    date not null,
  motivo         text,
  cambiado_por   text not null,                         -- 'admin:<email>' | 'colegio:<codigo>'
  created_at     timestamptz not null default now()
);
create index if not exists fechas_toma_cambios_fecha_idx on public.fechas_toma_cambios (fecha_toma_id, created_at desc);
alter table public.fechas_toma_cambios enable row level security;

-- ─────────────────────────────────────────────────────────────
-- 2. Recordatorios a las familias, con tope y canal (Foco Aviso → «Avisos»)
--    Una sola tabla que hace de cola y de registro. Un cron manda los pendientes.
-- ─────────────────────────────────────────────────────────────
alter table public.familias add column if not exists avisos_email boolean not null default true;
alter table public.familias add column if not exists avisos_whatsapp boolean not null default false;
alter table public.familias add column if not exists whatsapp_optin_at timestamptz;   -- consentimiento explícito: Meta lo exige
alter table public.familias add column if not exists avisos_baja_at timestamptz;      -- «no quiero más mensajes»

create table if not exists public.avisos_familia (
  id            uuid primary key default gen_random_uuid(),
  familia_id    uuid not null references public.familias(id) on delete cascade,
  alumno_id     uuid references public.alumnos(id) on delete set null,
  fecha_toma_id uuid references public.fechas_toma_curso(id) on delete set null,
  pedido_id     uuid references public.pedidos(id) on delete set null,
  tipo          text not null
                check (tipo in ('fecha_confirmada','fecha_reprogramada','dia_previo','listo_retiro')),
  canal         text not null check (canal in ('email','whatsapp')),
  -- Para que nada salga dos veces: el mismo aviso nunca se encola dos veces (el cron corre dos veces, el admin guarda dos veces).
  -- Se arma en el servidor: tipo|familia|curso|fecha (o pedido_id para listo_retiro) |canal
  clave_envio   text not null unique,
  estado        text not null default 'pendiente'
                check (estado in ('pendiente','enviando','enviado','fallido','omitido_tope','omitido_baja','cancelado')),
  enviar_desde  timestamptz not null default now(),     -- dia_previo: el día anterior a las 18:00 (hora argentina)
  intentos      integer not null default 0,
  proveedor_id  text,                                   -- id de Resend o wamid de WhatsApp
  error         text,
  enviado_at    timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists avisos_familia_cola_idx on public.avisos_familia (estado, enviar_desde) where estado = 'pendiente';
create index if not exists avisos_familia_familia_idx on public.avisos_familia (familia_id, created_at desc);
create index if not exists avisos_familia_alumno_idx on public.avisos_familia (alumno_id);
create index if not exists avisos_familia_fecha_idx on public.avisos_familia (fecha_toma_id);
create index if not exists avisos_familia_pedido_idx on public.avisos_familia (pedido_id);
alter table public.avisos_familia enable row level security;

-- Tope por temporada: no más de N mensajes enviados por familia+alumno (3 por defecto).
-- Se controla al enviar, no al encolar: si se llegó al tope, la fila pasa a 'omitido_tope'.
-- (Se guarda en configuracion como 'avisos_tope_por_alumno' para poder cambiarlo sin migración.)

-- ─────────────────────────────────────────────────────────────
-- 3. Efectivo en sobre (OPCIONAL: decisión del negocio, ver architecture.md)
--    pedidos.metodo_pago es texto libre (mercadopago | nave | transferencia). Se sumaría 'efectivo'.
--    pedidos.numero_sobre ya existe.
-- ─────────────────────────────────────────────────────────────
alter table public.pedidos add column if not exists efectivo_recibido_at timestamptz;
alter table public.pedidos add column if not exists efectivo_recibido_por text;
create index if not exists pedidos_efectivo_pendiente_idx on public.pedidos (colegio_id, curso_codigo)
  where metodo_pago = 'efectivo' and efectivo_recibido_at is null;
