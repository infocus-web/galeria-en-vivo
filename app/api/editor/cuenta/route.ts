import { db } from '@/lib/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const SITIO = 'https://afterraw.app';
const esc = (t: string) => t.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const json = (cuerpo: object, status = 200) => Response.json(cuerpo, { status });

/** Email de confirmación de After RAW (fondo oscuro, crema y celeste, como el logo). */
function emailConfirmar(link: string) {
  const l = esc(link);
  return `<!doctype html><html><body style="margin:0;background:#0e0d0c;font-family:Helvetica,Arial,sans-serif;color:#f2efe9">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#0e0d0c;padding:40px 16px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px">
<tr><td style="padding:0 0 28px;font-family:Georgia,serif;font-size:30px;letter-spacing:4px;color:#f2efe9">AFTER&nbsp;RAW</td></tr>
<tr><td style="background:#1a1816;border:1px solid #2c2925;border-radius:14px;padding:36px 32px">
<p style="margin:0 0 10px;font-size:13px;letter-spacing:2px;text-transform:uppercase;color:#7cc4e8">Último paso</p>
<h1 style="margin:0 0 18px;font-family:Georgia,serif;font-weight:normal;font-size:28px;line-height:1.25;color:#f2efe9">Confirmá tu cuenta</h1>
<p style="margin:0 0 28px;font-size:16px;line-height:1.6;color:#cfc9bf">Tocá el botón para activar tu cuenta de After RAW. Después volvé a Lightroom e iniciá sesión con tu email y tu contraseña. Tus primeros 7 días son gratis.</p>
<table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="border-radius:999px;background:#f2efe9">
<a href="${l}" style="display:inline-block;padding:15px 34px;font-size:16px;font-weight:bold;color:#0e0d0c;text-decoration:none;border-radius:999px">Confirmar mi cuenta</a>
</td></tr></table>
<p style="margin:28px 0 0;font-size:13px;line-height:1.6;color:#8a847b">Si el botón no anda, copiá este enlace en el navegador:<br><a href="${l}" style="color:#7cc4e8;word-break:break-all">${l}</a></p>
</td></tr>
<tr><td style="padding:22px 4px 0;font-size:12px;line-height:1.6;color:#6f6a62">Si no creaste una cuenta en After RAW, ignorá este email.<br><a href="${SITIO}" style="color:#8a847b">afterraw.app</a></td></tr>
</table></td></tr></table></body></html>`;
}

async function cuentaPorMail(email: string) {
  for (let page = 1; page <= 20; page++) {
    const { data, error } = await db().auth.admin.listUsers({ page, perPage: 1000 });
    if (error) return null;
    const u = data.users.find((x) => x.email?.toLowerCase() === email);
    if (u) return u;
    if (data.users.length < 1000) return null;
  }
  return null;
}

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
  const key = process.env.RESEND_API_KEY;
  if (!key) return json({ error: 'No se pudo crear la cuenta ahora. Probá en un rato.' }, 503);

  const sb = db();
  let uid: string;
  let token: string;
  let tipo = 's';
  const alta = await sb.auth.admin.generateLink({ type: 'signup', email, password: clave });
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
    const { Resend } = await import('resend');
    const r = await new Resend(key).emails.send({
      from: process.env.AFTERRAW_FROM_EMAIL || 'After RAW <hola@afterraw.app>',
      to: email,
      subject: 'Confirmá tu cuenta de After RAW',
      html: emailConfirmar(link),
      text: `Confirmá tu cuenta de After RAW: ${link}\n\nDespués volvé a Lightroom e iniciá sesión. Si no creaste una cuenta, ignorá este email.`,
    });
    if (r.error) throw new Error(r.error.message);
  } catch (e) {
    console.error('email confirmar after raw', e);
    if (tipo === 's') await sb.auth.admin.deleteUser(uid); // sin email no la puede confirmar: que pueda intentar de nuevo
    return json({ error: 'No pudimos mandarte el email. Probá de nuevo en un rato.' }, 502);
  }
  return json({ estado: 'confirmar' });
}
