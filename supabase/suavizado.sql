-- Difuminado de la muestra en eventos de venta, elegido por el fotógrafo en cada evento (2 a 12, 6 = el de siempre).
-- Ya aplicado en Supabase (proyecto "Venta Fotos online") el 22/12.
alter table public.gv_events add column if not exists suavizado smallint not null default 6
  constraint gv_events_suavizado_rango check (suavizado between 2 and 12);
