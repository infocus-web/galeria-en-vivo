-- Fotos reexportadas: cuando una foto que ya está en la galería vuelve a exportarse
-- con el mismo número de cámara (retocada), la nueva versión queda en espera hasta que
-- el fotógrafo decide en el panel: reemplazar la original, subirla como foto nueva o descartarla.
-- Correr una vez en Supabase → SQL Editor (proyecto "Venta Fotos online").

-- Firma del archivo de origen ("tamaño:fecha de modificación") con que se subió cada foto
alter table public.gv_photos add column if not exists fuente text;

create table if not exists public.gv_reexportadas (
  id            uuid primary key default gen_random_uuid(),
  event_id      uuid not null references public.gv_events(id) on delete cascade,
  photo_id      uuid not null references public.gv_photos(id) on delete cascade,
  original_name text not null,
  thumb_path    text not null,
  web_path      text not null,
  width         int  not null,
  height        int  not null,
  color         text,
  hd_path       text,
  hd_drive_id   text,
  con_marca     boolean not null default false,
  fuente        text,
  created_at    timestamptz not null default now(),
  unique (photo_id) -- una sola versión en espera por foto: la más nueva pisa a la anterior
);
create index if not exists gv_reexportadas_event_idx on public.gv_reexportadas (event_id, created_at);
-- RLS sin políticas: solo el servidor accede
alter table public.gv_reexportadas enable row level security;
