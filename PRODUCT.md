# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Fotógrafos de eventos (casamientos, cumpleaños de 15, colegios, empresas) en Argentina. Usan el panel antes del evento para crearlo y configurarlo, y durante el evento —muchas veces desde el celular— para subir fotos, mostrar el QR y seguir las ventas. El admin de la plataforma (Infocus Producciones) además aprueba fotógrafos, mira todos los eventos y administra las comisiones.

Los invitados del evento no usan el panel: ven la galería pública (/e/…) desde el QR.

## Product Purpose

Que un fotógrafo muestre las fotos del evento en vivo: los invitados escanean un QR y ven cada foto apenas se sube. Opcionalmente, el fotógrafo vende las fotos (digitales y copias impresas) desde la misma galería y cobra por Mercado Pago. Éxito = el fotógrafo arma un evento en minutos, las fotos llegan solas desde su carpeta y los invitados compran.

## Positioning

- Fotos en vivo con QR durante el evento (no una entrega días después).
- En español y en pesos, pensado para Argentina: Mercado Pago, WhatsApp, precios en pesos.
- Venta de digitales y de copias impresas desde la misma galería.

## Operating Context

- Panel unificado en /panel con menú lateral (barra en el celular): Inicio, Eventos, Ventas, Pedidos, Mi estudio, Ayuda; sección Plataforma solo para admin (Fotógrafos, Todos los eventos, Comisiones, Google Drive).
- Se usa en la compu en el estudio y en el celular en el salón, con poca luz y apuro.
- Subida: web, carpeta vigilada desde el navegador y programa de la notebook.
- Cobros: cada fotógrafo conecta su Mercado Pago; la plataforma cobra una comisión por venta (marketplace_fee). Fotos HD de eventos en venta en Google Drive.

## Capabilities and Constraints

- Next.js 15 (App Router), Supabase (Auth, base y storage), Vercel. Estilos en CSS propio (app/globals.css, app/plataforma.css, app/ui.css), sin framework de UI.
- Cambios en la base solo aditivos; main despliega a producción con eventos reales.
- La galería del invitado y el cartel A5 tienen su propio estilo y no forman parte del panel.

## Brand Commitments

- Nombre «Fotos en vivo» con el punto rojo de «en vivo».
- Modo día y modo noche, con el botón Día / Noche.
- Textos en español rioplatense, cercanos y concretos.

## Evidence on Hand

- Eventos reales de Infocus Producciones (Miriam's Lunch, Entrega de Diplomas) y un Evento de Prueba.
- Sin testimonios, clientes ni cifras publicadas: no inventarlos.

## Product Principles

1. Lo que pasa en vivo manda: subir y ver fotos tiene que ser lo más rápido del panel.
2. Cero aprendizaje: cada pantalla dice qué hacer con palabras, no con íconos sueltos.
3. La plata, clara: cuánto se vendió, cuánto queda y cuánto es comisión, sin hacer cuentas.
4. Pensado primero para el celular en el salón, sin perder comodidad en la compu.
