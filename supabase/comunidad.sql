-- Comunidad de After RAW (afterraw.app/comunidad): publicaciones de los suscriptores (perfiles para
-- descargar y antes/después), me gusta y comentarios. Todo lo nuevo queda «pendiente» hasta que un
-- admin lo aprueba en afterraw.app/admin. Solo la usa esta web con la clave de servicio: RLS sin políticas.
create table if not exists public.comunidad_posts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  autor text not null check (char_length(autor) between 2 and 60),
  tipo text not null check (tipo in ('perfil', 'antes_despues')),
  titulo text not null check (char_length(titulo) between 3 and 90),
  texto text check (char_length(texto) <= 3000),
  antes_path text,
  despues_path text,
  perfil_path text,
  perfil_fotos integer,
  perfil_bytes integer,
  estado text not null default 'pendiente' check (estado in ('pendiente', 'aprobado', 'rechazado')),
  megusta integer not null default 0,
  descargas integer not null default 0,
  creado timestamptz not null default now()
);
create index if not exists comunidad_posts_estado on public.comunidad_posts (estado, creado desc);
create index if not exists comunidad_posts_user on public.comunidad_posts (user_id, creado desc);

create table if not exists public.comunidad_megusta (
  post_id uuid not null references public.comunidad_posts (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  creado timestamptz not null default now(),
  primary key (post_id, user_id)
);

create table if not exists public.comunidad_comentarios (
  id bigint generated always as identity primary key,
  post_id uuid not null references public.comunidad_posts (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  autor text not null check (char_length(autor) between 2 and 60),
  texto text not null check (char_length(texto) between 2 and 1500),
  estado text not null default 'pendiente' check (estado in ('pendiente', 'aprobado', 'rechazado')),
  creado timestamptz not null default now()
);
create index if not exists comunidad_comentarios_post on public.comunidad_comentarios (post_id, estado, creado);
create index if not exists comunidad_comentarios_estado on public.comunidad_comentarios (estado, creado desc);

-- Cuenta de me gusta al día sin que dos clics a la vez se pisen
create or replace function public.comunidad_contar_megusta(p uuid) returns integer
language sql security definer set search_path = public as $$
  update public.comunidad_posts set megusta = (select count(*) from public.comunidad_megusta where post_id = p)
  where id = p returning megusta;
$$;
create or replace function public.comunidad_sumar_descarga(p uuid) returns void
language sql security definer set search_path = public as $$
  update public.comunidad_posts set descargas = descargas + 1 where id = p;
$$;
revoke all on function public.comunidad_contar_megusta(uuid), public.comunidad_sumar_descarga(uuid) from public, anon, authenticated;

alter table public.comunidad_posts enable row level security;
alter table public.comunidad_megusta enable row level security;
alter table public.comunidad_comentarios enable row level security;
revoke all on public.comunidad_posts, public.comunidad_megusta, public.comunidad_comentarios from anon, authenticated;
