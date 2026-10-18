-- Galería en vivo — esquema de base de datos
-- Instalado en el proyecto Supabase "Venta Fotos online" (tablas con prefijo gv_)
-- Pegar completo en Supabase → SQL Editor → Run (una sola vez).

create extension if not exists pgcrypto;

-- Eventos: cada uno tiene su link /e/<slug> y su QR
create table if not exists public.gv_events (
  id             uuid primary key default gen_random_uuid(),
  slug           text not null unique check (slug ~ '^[a-z0-9-]{3,80}$'),
  name           text not null,
  subtitle       text,
  logo_path      text,
  cover_path     text,
  theme          text not null default 'oscuro' check (theme in ('oscuro', 'claro', 'celeste')),
  allow_download boolean not null default true,
  allow_share    boolean not null default true,
  active         boolean not null default true,
  created_at     timestamptz not null default now()
);

-- Fotos: el script de la notebook sube 2 versiones (miniatura webp + web jpg)
create table if not exists public.gv_photos (
  id            uuid primary key default gen_random_uuid(),
  event_id      uuid not null references public.gv_events(id) on delete cascade,
  thumb_path    text not null,
  web_path      text not null,
  width         int  not null,
  height        int  not null,
  color         text,
  -- Número de cámara (nombre del archivo sin extensión, en mayúsculas, ej. DSC_1234).
  -- Es la clave anti-repetidas: la misma foto nunca entra dos veces al mismo evento,
  -- aunque la re-exportes o el script se reinicie.
  original_name text not null,
  created_at    timestamptz not null default now(),
  unique (event_id, original_name)
);

create index if not exists gv_photos_event_created_idx
  on public.gv_photos (event_id, created_at desc);

-- Seguridad: RLS activado SIN políticas públicas.
-- Nadie puede leer/listar las tablas con la clave pública; todo pasa por el
-- servidor (service role). Así un invitado no puede ver otros eventos.
alter table public.gv_events enable row level security;
alter table public.gv_photos enable row level security;

-- Bucket público para las imágenes (URLs con nombre aleatorio, cache 1 año).
-- Sin política de SELECT en storage.objects: se pueden ver por URL pero no listar.
insert into storage.buckets (id, name, public)
values ('galeria-vivo', 'galeria-vivo', true)
on conflict (id) do update set public = true;

-- Agregados después (ya aplicados en Supabase)
alter table public.gv_events add column if not exists client_user text;
alter table public.gv_events add column if not exists client_pass_hash text;
alter table public.gv_events add column if not exists print_sizes text not null default '10x15,13x18,15x21,20x30';
alter table public.gv_events add column if not exists print_sent_at timestamptz;
alter table public.gv_events add column if not exists sort_order text not null default 'desc' check (sort_order in ('asc','desc'));
alter table public.gv_photos add column if not exists hidden boolean not null default false;
alter table public.gv_photos add column if not exists to_print boolean not null default false;
alter table public.gv_photos add column if not exists print_size text;
alter table public.gv_photos add column if not exists print_qty int not null default 1 check (print_qty between 1 and 99);

-- Pedidos de impresión enviados por el cliente (registro histórico)
create table if not exists public.gv_print_orders (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.gv_events(id) on delete cascade,
  number int not null,
  items jsonb not null,
  total_photos int not null,
  total_copies int not null,
  status text not null default 'pendiente' check (status in ('pendiente','impreso')),
  created_at timestamptz not null default now(),
  unique (event_id, number)
);
alter table public.gv_print_orders enable row level security;

-- Vigencia del álbum (60 días incluidos, renovación por Mercado Pago, 30 días de gracia)
alter table public.gv_events add column if not exists expires_at timestamptz default (now() + interval '60 days');
alter table public.gv_events add column if not exists grace_days int not null default 30;
alter table public.gv_events add column if not exists price_month int not null default 5000;
alter table public.gv_events add column if not exists price_year int not null default 45000;
alter table public.gv_events add column if not exists client_email text;
alter table public.gv_events add column if not exists reminders_sent text[] not null default '{}';
alter table public.gv_events add column if not exists archived_at timestamptz;
create table if not exists public.gv_payments (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.gv_events(id) on delete cascade,
  plan text not null check (plan in ('mes','anio','manual')),
  months int not null,
  amount int not null,
  status text not null default 'pendiente',
  mp_preference_id text,
  mp_payment_id text unique,
  applied boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.gv_payments enable row level security;

-- Plataforma (etapa 1): cada evento pertenece a un fotógrafo (tabla fotografos del marketplace)
alter table public.gv_events add column if not exists fotografo_id uuid
  references public.fotografos(id) on delete set null;
create index if not exists gv_events_fotografo_idx on public.gv_events (fotografo_id);
-- Los eventos anteriores quedaron asignados a Infocus Producciones (de8d8d51-…).
-- proteger_campos_fotografo(): ahora también deja pasar a la service role
--   if public.es_admin() or auth.role() = 'service_role' then return new; end if;

-- Plataforma (etapa 2): el programa de subida de cada fotógrafo se vincula con un código
-- y después se autentica con un token personal (guardado solo como hash).
create table if not exists public.gv_upload_tokens (
  id            uuid primary key default gen_random_uuid(),
  fotografo_id  uuid not null references public.fotografos(id) on delete cascade,
  token_hash    text not null unique,
  equipo        text,
  creado_en     timestamptz not null default now(),
  ultimo_uso    timestamptz,
  revocado_en   timestamptz
);
create index if not exists gv_upload_tokens_fotografo_idx on public.gv_upload_tokens (fotografo_id);
alter table public.gv_upload_tokens enable row level security;

-- Códigos de vinculación: el programa pide uno, el fotógrafo lo aprueba en /panel/vincular
create table if not exists public.gv_upload_vinculos (
  id            uuid primary key default gen_random_uuid(),
  codigo        text not null unique,
  secreto_hash  text not null unique,
  equipo        text,
  fotografo_id  uuid references public.fotografos(id) on delete cascade,
  creado_en     timestamptz not null default now(),
  expira_en     timestamptz not null default now() + interval '15 minutes'
);
alter table public.gv_upload_vinculos enable row level security;
