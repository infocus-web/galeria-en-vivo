import { NextResponse } from 'next/server';
import { db } from '@/lib/server';
import { bearer, hashToken, nuevoCodigo, nuevoSecreto, nuevoToken } from '@/lib/tokensSubida';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Vinculación del programa de subida, en dos pasos:
 * 1) POST: el programa pide un código (lo muestra) y un secreto (se lo guarda).
 * 2) El fotógrafo aprueba el código en /panel/vincular. Mientras tanto el programa consulta
 *    GET con el secreto; cuando está aprobado recibe su token personal, una sola vez.
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const equipo = String(body?.equipo || '').trim().slice(0, 60) || null;
  const sb = db();
  // Limpieza de códigos viejos que nadie aprobó
  await sb.from('gv_upload_vinculos').delete().lt('expira_en', new Date(Date.now() - 86_400_000).toISOString());

  const secreto = nuevoSecreto();
  for (let i = 0; i < 5; i++) {
    const codigo = nuevoCodigo();
    const { data, error } = await sb
      .from('gv_upload_vinculos')
      .insert({ codigo, secreto_hash: hashToken(secreto), equipo })
      .select('codigo,expira_en')
      .single();
    if (!error) {
      return NextResponse.json({
        codigo: data.codigo,
        secreto,
        expira: data.expira_en,
        // La misma web a la que habla el programa (producción o un preview)
        url: `${new URL(req.url).origin}/panel/vincular?codigo=${data.codigo}`,
      });
    }
    if (error.code !== '23505') return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ error: 'No se pudo generar el código, probá de nuevo' }, { status: 500 });
}

export async function GET(req: Request) {
  const secreto = bearer(req);
  if (!secreto) return NextResponse.json({ error: 'Falta el secreto' }, { status: 401 });
  const sb = db();
  const { data: v } = await sb
    .from('gv_upload_vinculos')
    .select('id,equipo,fotografo_id,expira_en')
    .eq('secreto_hash', hashToken(secreto))
    .maybeSingle();
  if (!v) return NextResponse.json({ error: 'El código no existe: pedí uno nuevo' }, { status: 404 });
  if (!v.fotografo_id) {
    if (new Date(v.expira_en).getTime() < Date.now())
      return NextResponse.json({ error: 'El código venció: pedí uno nuevo' }, { status: 410 });
    return NextResponse.json({ estado: 'pendiente' });
  }

  // Aprobado: se borra el código (si dos consultas llegan juntas, solo una se lo lleva) y se entrega el token
  const { data: tomado } = await sb.from('gv_upload_vinculos').delete().eq('id', v.id).select('id');
  if (!tomado?.length) return NextResponse.json({ error: 'El código ya se usó: pedí uno nuevo' }, { status: 409 });
  const token = nuevoToken();
  const { error } = await sb
    .from('gv_upload_tokens')
    .insert({ fotografo_id: v.fotografo_id, token_hash: hashToken(token), equipo: v.equipo });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const { data: f } = await sb.from('fotografos').select('nombre').eq('id', v.fotografo_id).maybeSingle();
  return NextResponse.json({ estado: 'listo', token, fotografo: { nombre: f?.nombre ?? '' } });
}
