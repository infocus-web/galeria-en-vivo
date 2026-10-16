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
