-- Venta del editor para Lightroom: licencias + suscripciones de Mercado Pago. Solo agrega tablas.
-- La tabla licencias es la misma que usa el servidor del plugin (lightroom-sin-aftershoot/servidor/esquema.sql).
create table if not exists public.licencias (
  user_id uuid primary key references auth.users (id) on delete cascade,
  estado text not null default 'prueba' check (estado in ('prueba', 'activa', 'vencida')),
  vence timestamptz,
  nota text,
  creado timestamptz not null default now()
);
alter table public.licencias enable row level security;

-- Una fila por suscripción de Mercado Pago (preapproval). El aviso de Mercado Pago la actualiza.
create table if not exists public.editor_suscripciones (
  mp_preapproval_id text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  estado text not null,                       -- pending / authorized / paused / cancelled (de Mercado Pago)
  proximo_cobro timestamptz,
  creado timestamptz not null default now(),
  actualizado timestamptz not null default now()
);
create index if not exists editor_suscripciones_user on public.editor_suscripciones (user_id);
alter table public.editor_suscripciones enable row level security;

-- Ajustes sueltos (por ahora, el id del plan de Mercado Pago que se crea la primera vez).
create table if not exists public.editor_ajustes (
  clave text primary key,
  valor text not null
);
alter table public.editor_ajustes enable row level security;

-- Bucket privado para el instalador (editor/instalador.zip). Se descarga con link firmado solo con licencia vigente.
insert into storage.buckets (id, name, public) values ('editor', 'editor', false) on conflict (id) do nothing;

-- Tablas del servidor del plugin (las mismas de lightroom-sin-aftershoot/servidor/esquema.sql):
-- lo que aprende de cada usuario, su modelo y los estilos que comparte. Solo las usa el servidor
-- y esta web con la clave de servicio: RLS activado y sin políticas.
create table if not exists public.ejemplos (
  user_id uuid not null references auth.users (id) on delete cascade,
  clave text not null,
  evento text not null,
  archivo text,
  captura double precision,
  white_balance text,
  agregado timestamptz not null default now(),
  ajustes jsonb not null,
  datos jsonb not null,
  primary key (user_id, clave)
);
create index if not exists ejemplos_por_evento on public.ejemplos (user_id, evento);

create table if not exists public.modelos (
  user_id uuid not null references auth.users (id) on delete cascade,
  cual text not null check (cual in ('actual', 'anterior')),
  creado timestamptz not null default now(),
  eventos text[] not null default '{}',
  fotos integer,
  resumen text,
  pickle bytea not null,
  constraint modelos_pkey primary key (user_id, cual) deferrable initially deferred
);

-- Estilos que los suscriptores comparten (sección /editor/estilos). Copia del modelo al compartirlo.
create table if not exists public.estilos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users (id) on delete cascade,
  nombre text not null check (char_length(nombre) between 2 and 60),
  autor text not null check (char_length(autor) between 2 and 60),
  descripcion text check (char_length(descripcion) <= 400),
  fotos integer,
  eventos integer,
  publicado boolean not null default true,
  usos integer not null default 0,
  creado timestamptz not null default now(),
  actualizado timestamptz not null default now(),
  pickle bytea not null
);
create index if not exists estilos_publicados on public.estilos (publicado, actualizado desc);

alter table public.ejemplos enable row level security;
alter table public.modelos enable row level security;
alter table public.estilos enable row level security;
revoke all on public.licencias, public.ejemplos, public.modelos, public.estilos from anon, authenticated;

-- Sugerencias de los usuarios de After RAW (afterraw.app/sugerencias); se leen en afterraw.app/admin.
create table if not exists public.editor_sugerencias (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users (id) on delete set null,
  email text not null,
  texto text not null,
  origen text not null default 'web',
  leida boolean not null default false,
  creado timestamptz not null default now()
);
create index if not exists editor_sugerencias_creado on public.editor_sugerencias (creado desc);
alter table public.editor_sugerencias enable row level security;
