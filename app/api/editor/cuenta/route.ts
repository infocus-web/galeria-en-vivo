import { db } from '@/lib/server';
import { SITIO, cuentaPorMail, emailAfterRaw, enviarAfterRaw } from '@/lib/editor-email';
import { anotarAlta } from '@/lib/editor-venta';

const json = (cuerpo: object, status = 200) => Response.json(cuerpo, { status });

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Alta de cuenta desde el programa (remoto.py crear). Crea la cuenta sin confirmar y manda el email de
 * confirmación por Resend desde afterraw.app; el enlace lleva a afterraw.app/confirmar.
 */
export async function POST(req: Request) {
  let email = '';
  let clave = '';
  try {
    const b = (await req.json()) as { email?: string; clave?: string };
    email = String(b.email ?? '').trim().toLowerCase().slice(0, 120);
    clave = String(b.clave ?? '');
  } catch {
    return json({ error: 'Pedido inválido.' }, 400);
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: 'Revisá el email: parece incompleto.' }, 400);
  if (clave.length < 8 || clave.length > 200) return json({ error: 'La contraseña tiene que tener al menos 8 caracteres.' }, 400);
  if (!process.env.RESEND_API_KEY) return json({ error: 'No se pudo crear la cuenta ahora. Probá en un rato.' }, 503);

  const sb = db();
  let uid: string;
  let token: string;
  let tipo = 's';
  const alta = await sb.auth.admin.generateLink({ type: 'signup', email, password: clave, options: { data: { after_raw: true } } });
  if (alta.data?.properties?.hashed_token && alta.data.user) {
    uid = alta.data.user.id;
    token = alta.data.properties.hashed_token;
  } else if (/already|registered|exists/i.test(alta.error?.message ?? '')) {
    // Ya existe: si nunca la confirmó, se le cambia la contraseña por la nueva y se le reenvía el email
    const previa = await cuentaPorMail(email);
    if (!previa || previa.email_confirmed_at) return json({ error: 'Ese email ya tiene cuenta. Tocá «Ya tengo cuenta» e iniciá sesión.' }, 409);
    await sb.auth.admin.updateUserById(previa.id, { password: clave });
    const m = await sb.auth.admin.generateLink({ type: 'magiclink', email });
    if (!m.data?.properties?.hashed_token) return json({ error: 'No se pudo crear la cuenta. Probá de nuevo.' }, 500);
    uid = previa.id;
    token = m.data.properties.hashed_token;
    tipo = 'm';
  } else {
    console.error('alta after raw', alta.error);
    return json({ error: 'No se pudo crear la cuenta. Probá de nuevo.' }, 500);
  }
  const link = `${SITIO}/confirmar?t=${encodeURIComponent(token)}&k=${tipo}`;
  try {
    await enviarAfterRaw(email, 'Confirmá tu cuenta de After RAW', emailAfterRaw({
      kicker: 'Último paso',
      titulo: 'Confirmá tu cuenta',
      texto: 'Tocá el botón para activar tu cuenta de After RAW. Después volvé a Lightroom e iniciá sesión con tu email y tu contraseña. Tus primeros 14 días son gratis.',
      boton: 'Confirmar mi cuenta',
      link,
      pie: 'Si no creaste una cuenta en After RAW, ignorá este email.',
    }), `Confirmá tu cuenta de After RAW: ${link}`);
  } catch (e) {
    console.error('email confirmar after raw', e);
    if (tipo === 's') await sb.auth.admin.deleteUser(uid); // sin email no la puede confirmar: que pueda intentar de nuevo
    return json({ error: 'No pudimos mandarte el email. Probá de nuevo en un rato.' }, 502);
  }
  if (tipo === 's') await anotarAlta(uid, req.headers, 'programa');
  return json({ estado: 'confirmar' });
}
