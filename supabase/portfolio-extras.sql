-- Portfolio: trabajos (álbumes), servicios, opiniones y consultas (21/11/2026).
-- Solo agrega. Correr una vez en el SQL Editor de Supabase (proyecto "Venta Fotos online").

-- Trabajos: cada fiesta o sesión como un álbum con título, lugar y fotos
create table if not exists public.gv_trabajos (
  id uuid primary key default gen_random_uuid(),
  fotografo_id uuid not null references public.fotografos(id) on delete cascade,
  slug text not null,
  titulo text not null,
  categoria text not null check (categoria in ('eventos','retratos','escolar','restauracion')),
  lugar text,
  fecha date,
  descripcion text,
  posicion int not null default 0,
  creado_en timestamptz not null default now(),
  unique (fotografo_id, slug)
);
alter table public.gv_trabajos enable row level security;
alter table public.gv_portfolio add column if not exists trabajo_id uuid references public.gv_trabajos(id) on delete set null;
create index if not exists gv_portfolio_trabajo on public.gv_portfolio (trabajo_id);

-- Servicios (sin precios: el cliente consulta)
create table if not exists public.gv_servicios (
  id uuid primary key default gen_random_uuid(),
  fotografo_id uuid not null references public.fotografos(id) on delete cascade,
  titulo text not null,
  descripcion text,
  incluye text,            -- una línea por ítem
  posicion int not null default 0,
  creado_en timestamptz not null default now()
);
alter table public.gv_servicios enable row level security;

-- Opiniones de clientes (las carga el fotógrafo)
create table if not exists public.gv_opiniones (
  id uuid primary key default gen_random_uuid(),
  fotografo_id uuid not null references public.fotografos(id) on delete cascade,
  nombre text not null,
  evento text,
  texto text not null,
  posicion int not null default 0,
  creado_en timestamptz not null default now()
);
alter table public.gv_opiniones enable row level security;

-- Consultas que llegan desde el formulario del portfolio
create table if not exists public.gv_consultas (
  id uuid primary key default gen_random_uuid(),
  fotografo_id uuid not null references public.fotografos(id) on delete cascade,
  nombre text not null,
  email text,
  telefono text,
  servicio text,
  fecha_evento date,
  mensaje text,
  leida boolean not null default false,
  creado_en timestamptz not null default now()
);
create index if not exists gv_consultas_fotografo on public.gv_consultas (fotografo_id, creado_en desc);
alter table public.gv_consultas enable row level security;

-- Sin políticas: solo el servidor (service role) lee y escribe.
