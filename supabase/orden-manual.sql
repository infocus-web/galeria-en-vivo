-- Orden manual de fotos (arrastrar y soltar en el panel del evento).
-- Correr ANTES de publicar el código que lo usa.
alter table public.gv_photos add column if not exists posicion integer;
comment on column public.gv_photos.posicion is 'Orden manual armado por el fotógrafo (arrastrar y soltar). Null = sin posición: va al final.';
alter table public.gv_events drop constraint if exists gv_events_sort_order_check;
alter table public.gv_events add constraint gv_events_sort_order_check
  check (sort_order = any (array['asc'::text, 'desc'::text, 'manual'::text]));
