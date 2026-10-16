# Galería en vivo

Los invitados escanean un QR y ven, en tiempo real, las fotos que vas sacando.

```
Cámara → carpeta de la notebook → uploader/subir.mjs → Supabase → celulares (al instante)
```

- **Rápida:** la notebook achica cada foto antes de subirla (miniatura ~60 KB + versión web 2048 px ~400 KB). El celular nunca baja el archivo original.
- **Sin repetidas:** la clave de cada foto es su número de cámara (`DSC_1234`). Si vuelve a aparecer en la carpeta, se saltea; la base de datos además lo bloquea con un índice único.
- **En vivo:** Supabase Realtime + un chequeo de respaldo cada 15 s por si el celular se queda sin señal.

## Estructura

| Ruta | Qué es |
|---|---|
| `supabase/schema.sql` | Tablas, seguridad y bucket. Se corre una vez. |
| `lib/server.ts` | Acceso a Supabase (solo servidor) |
| `lib/auth.ts`, `middleware.ts` | Login del panel admin |
| `app/e/[slug]/page.tsx` + `Gallery.tsx` | Galería del invitado |
| `app/api/e/[slug]/fotos/route.ts` | Chequeo de respaldo de fotos nuevas |
| `app/admin/…` | Panel: eventos, opciones, QR, cartel A5, borrar fotos |
| `app/api/qr/[slug]/route.ts` | QR en PNG 1600 px |
| `uploader/` | Script que corre en tu notebook durante el evento |

## Puesta en marcha (una sola vez)

1. **Supabase:** creá un proyecto nuevo → *SQL Editor* → pegá `supabase/schema.sql` → *Run*.
2. **Vercel:** subí el repo a GitHub e importalo en Vercel. Cargá las variables de `.env.example`
   (Settings → Environment Variables) y hacé *Redeploy*. Las `NEXT_PUBLIC_…` se graban al compilar,
   así que si las cambiás tenés que volver a deployar.
3. **Notebook:** en la carpeta `uploader`:
   ```
   npm install
   copy .env.example .env      (y completá SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY)
   ```

## En cada evento

1. Entrá a `https://tu-dominio/admin` → **Nuevo evento** → poné nombre, subtítulo y logo.
2. Descargá el **QR** o imprimí el **Cartel A5** para las mesas.
3. En la notebook: doble clic en `uploader/subir.bat`, pegá el código del evento y arrastrá la carpeta
   donde caen las fotos (tethering o export de Lightroom). O por consola:
   ```
   node subir.mjs --evento ana-juan-k7p2q --carpeta "C:\Fotos\Export"
   ```
4. Listo: cada foto nueva aparece en los celulares en 2–4 segundos.

Si se corta internet, el script reintenta solo. Si lo cerrás y lo volvés a abrir, sigue desde donde quedó
sin repetir nada (consulta qué números ya están en la galería).

### Opciones por evento (panel)
- **Visible:** apagado = la galería muestra "no disponible".
- **Permitir descargar / compartir:** con las dos apagadas queda en modo *solo ver*.
- **Estilo** oscuro o claro, **logo** del evento o cliente.
- Las fotos se pueden quitar una por una (desaparecen de los celulares al instante).

### Formatos
JPG, PNG, TIFF, WEBP y HEIC. Los RAW (`.CR3`, `.NEF`, `.ARW`) se ignoran: exportá JPG desde la cámara
(RAW+JPG) o desde Lightroom a la carpeta vigilada.

## Desarrollo local
```
npm install
copy .env.example .env.local
npm run dev
```

## graphify
Una vez clonado el repo, correr desde la raíz `scripts/setup-graphify.bat` (Windows) o
`sh scripts/setup-graphify.sh`.
