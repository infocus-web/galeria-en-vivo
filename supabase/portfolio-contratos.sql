-- Portfolio público y contratos de cada fotógrafo (21/11/2026).
-- Solo agrega: no modifica tablas existentes (fotografos la comparte el marketplace).
-- Correr una vez en el SQL Editor de Supabase (proyecto "Venta Fotos online").

-- Datos extra del estudio: texto del portfolio y titular que firma los contratos
create table if not exists public.gv_estudio_extra (
  fotografo_id uuid primary key references public.fotografos(id) on delete cascade,
  bio text,
  titular text,            -- nombre y apellido que firma los contratos
  dni text,
  domicilio text,
  jurisdiccion text,       -- ej: "Lomas de Zamora" (tribunales ordinarios)
  actualizado_en timestamptz not null default now()
);
alter table public.gv_estudio_extra enable row level security;

-- Fotos del portfolio (bucket público galeria-vivo, carpeta portfolio/<fotografo>/)
create table if not exists public.gv_portfolio (
  id uuid primary key default gen_random_uuid(),
  fotografo_id uuid not null references public.fotografos(id) on delete cascade,
  categoria text not null check (categoria in ('eventos','retratos','escolar','restauracion')),
  thumb_path text not null,
  web_path text not null,
  width int not null,
  height int not null,
  posicion int not null default 0,
  creado_en timestamptz not null default now()
);
create index if not exists gv_portfolio_fotografo on public.gv_portfolio (fotografo_id, categoria, posicion);
alter table public.gv_portfolio enable row level security;

-- Contratos: los datos variables van en "datos" (jsonb); al aceptarse quedan congelados
create table if not exists public.gv_contratos (
  id uuid primary key default gen_random_uuid(),
  fotografo_id uuid not null references public.fotografos(id) on delete cascade,
  numero text not null,                 -- 2026-0001, correlativo por fotógrafo y año
  codigo text not null unique,          -- para el link público /contrato/<codigo>
  datos jsonb not null,
  estado text not null default 'pendiente' check (estado in ('pendiente','aceptado')),
  aceptado_en timestamptz,
  aceptado_nombre text,
  aceptado_dni text,
  aceptado_ip text,
  aceptado_agente text,
  autoriza_uso boolean,
  creado_en timestamptz not null default now(),
  unique (fotografo_id, numero)
);
create index if not exists gv_contratos_fotografo on public.gv_contratos (fotografo_id, creado_en desc);
alter table public.gv_contratos enable row level security;

-- Sin políticas: solo el servidor (service role) lee y escribe, igual que el resto de la galería.
