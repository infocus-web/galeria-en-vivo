import { db } from '@/lib/server';

export const dynamic = 'force-dynamic';

const POR_DEFECTO = { version: '1.15', descargar: 'https://afterraw.app/listo' };

/**
 * Última versión del plugin After RAW (el plugin la mira una vez por día para avisar que hay una nueva).
 * La escribe solo el workflow «Publicar After RAW» de GitHub Actions al subir los instaladores al bucket
 * (editor_ajustes, clave version_plugin), así nunca avisa de una versión que todavía no se puede descargar.
 */
export async function GET() {
  let cuerpo = POR_DEFECTO;
  try {
    const { data } = await db().from('editor_ajustes').select('valor').eq('clave', 'version_plugin').maybeSingle();
    if (data?.valor) cuerpo = { ...POR_DEFECTO, ...(JSON.parse(data.valor) as typeof POR_DEFECTO) };
  } catch (e) {
    console.error('version after raw', e);
  }
  return Response.json(cuerpo, { headers: { 'Cache-Control': 'public, max-age=300' } });
}
