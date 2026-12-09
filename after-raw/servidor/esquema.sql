-- Tablas del servidor de "Editar como JANOS" (Supabase).
-- Solo las usa el servidor, conectado directo a Postgres: tienen RLS activado y ninguna politica,
-- asi que con la clave publica (la que lleva el plugin) no se puede leer ni escribir nada.

-- Licencia de cada cuenta. El servidor crea una de prueba la primera vez que alguien la usa.
-- Para activar a alguien: update licencias set estado = 'activa', vence = '2027-12-31' where user_id = ...
create table if not exists public.licencias (
  user_id uuid primary key references auth.users (id) on delete cascade,
  estado text not null default 'prueba' check (estado in ('prueba', 'activa', 'vencida')),
  vence timestamptz,                      -- null: no vence
  nota text,                              -- para anotar pagos, etc.
  creado timestamptz not null default now()
);

-- Cada foto que aprendio: los numeros que saca el plugin del RAW (datos) y los ajustes finales del usuario.
create table if not exists public.ejemplos (
  user_id uuid not null references auth.users (id) on delete cascade,
  clave text not null,                    -- nombre de archivo | fecha de captura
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

-- El modelo aprendido de cada usuario (actual y el anterior, para poder volver atras).
create table if not exists public.modelos (
  user_id uuid not null references auth.users (id) on delete cascade,
  cual text not null check (cual in ('actual', 'anterior')),
  creado timestamptz not null default now(),
  eventos text[] not null default '{}',
  fotos integer,
  resumen text,
  pickle bytea not null,
  -- se verifica al final de cada transaccion: permite intercambiar actual y anterior
  constraint modelos_pkey primary key (user_id, cual) deferrable initially deferred
);

alter table public.licencias enable row level security;
alter table public.ejemplos enable row level security;
alter table public.modelos enable row level security;
revoke all on public.licencias, public.ejemplos, public.modelos from anon, authenticated;

-- Estilos que los usuarios comparten con los demas suscriptores (seccion "Estilos" de la web).
-- Se guarda una copia del modelo del autor al momento de compartirlo: si despues sigue aprendiendo,
-- el estilo compartido no cambia hasta que lo vuelva a compartir.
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
alter table public.estilos enable row level security;
revoke all on public.estilos from anon, authenticated;

-- Computadoras de cada cuenta (máximo 2, MAX_EQUIPOS). El plugin manda un id por computadora.
create table if not exists public.editor_equipos (
  user_id uuid not null references auth.users(id) on delete cascade,
  equipo text not null,
  nombre text not null default 'Computadora',
  creado timestamptz not null default now(),
  visto timestamptz not null default now(),
  primary key (user_id, equipo)
);
alter table public.editor_equipos enable row level security;
revoke all on public.editor_equipos from anon, authenticated;
