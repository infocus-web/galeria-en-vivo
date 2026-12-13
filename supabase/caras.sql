-- Búsqueda por selfie (13/12/2026)
-- Las caras de cada foto se analizan en el navegador del fotógrafo (panel del evento) y acá se guarda
-- solo su «huella» numérica (1024 números). La selfie del invitado se analiza en su celular: nunca se sube.
-- Pegar en Supabase → SQL Editor → Run (una sola vez). Se puede volver a correr sin problema.

create extension if not exists vector with schema extensions;

create table if not exists public.gv_caras (
  id        bigint generated always as identity primary key,
  event_id  uuid not null references public.gv_events(id) on delete cascade,
  photo_id  uuid not null references public.gv_photos(id) on delete cascade,
  huella    extensions.vector(1024) not null,
  creado_en timestamptz not null default now()
);
create index if not exists gv_caras_event_idx on public.gv_caras (event_id);
create index if not exists gv_caras_photo_idx on public.gv_caras (photo_id);
-- Solo el servidor accede (service role): RLS activado y sin políticas
alter table public.gv_caras enable row level security;

-- Cuándo se analizaron las caras de la foto (null = falta)
alter table public.gv_photos add column if not exists caras_at timestamptz;
create index if not exists gv_photos_caras_pend_idx on public.gv_photos (event_id, created_at) where caras_at is null;

-- Fotos del evento donde aparece la cara de la selfie, de la más parecida a la menos.
-- «similitud» usa la misma escala que la librería (Human): 0 a 1, desde 0.5 se considera la misma persona.
create or replace function public.buscar_caras(p_event uuid, p_huella extensions.vector(1024), p_min float default 0.55, p_limite int default 300)
returns table (photo_id uuid, similitud float)
language sql stable security definer
set search_path = public, extensions
as $$
  select c.photo_id, max((0.8 - (c.huella <-> p_huella) / 20) / 0.6) as similitud
  from gv_caras c
  join gv_photos p on p.id = c.photo_id
  where c.event_id = p_event and p.hidden = false
  group by c.photo_id
  having max((0.8 - (c.huella <-> p_huella) / 20) / 0.6) >= p_min
  order by similitud desc
  limit p_limite;
$$;
revoke execute on function public.buscar_caras(uuid, extensions.vector, float, int) from public, anon, authenticated;
grant execute on function public.buscar_caras(uuid, extensions.vector, float, int) to service_role;
