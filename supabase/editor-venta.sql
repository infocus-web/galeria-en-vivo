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
