import 'server-only';
import { db } from '@/lib/server';

/** Emails de After RAW: salen por Resend desde afterraw.app con el diseño de la marca. */
export const SITIO = 'https://afterraw.app';
const esc = (t: string) => t.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

export function emailAfterRaw(o: { kicker: string; titulo: string; texto: string; boton: string; link: string; pie: string }) {
  const l = esc(o.link);
  return `<!doctype html><html><body style="margin:0;background:#070706;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;color:#f2efe9">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#070706;padding:40px 16px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px">
<tr><td align="center" style="padding:0 0 28px"><a href="${SITIO}"><img src="${SITIO}/after-raw/logo-email.jpg" width="164" height="188" alt="After RAW" style="display:block;border:0;width:164px;height:188px;color:#f2efe9;font-size:28px;font-weight:bold"></a></td></tr>
<tr><td style="background:#1a1816;border:1px solid #2c2925;border-radius:14px;padding:36px 32px">
<p style="margin:0 0 10px;font-size:14px;font-weight:600;color:#3fd9ec">${esc(o.kicker)}</p>
<h1 style="margin:0 0 18px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;font-weight:bold;font-size:30px;line-height:1.15;letter-spacing:-0.5px;color:#f2efe9">${esc(o.titulo)}</h1>
<p style="margin:0 0 28px;font-size:16px;line-height:1.6;color:#cfc9bf">${esc(o.texto)}</p>
<table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="border-radius:999px;background:#f2efe9">
<a href="${l}" style="display:inline-block;padding:15px 34px;font-size:16px;font-weight:bold;color:#0e0d0c;text-decoration:none;border-radius:999px">${esc(o.boton)}</a>
</td></tr></table>
<p style="margin:28px 0 0;font-size:13px;line-height:1.6;color:#8a847b">Si el botón no anda, copiá este enlace en el navegador:<br><a href="${l}" style="color:#3fd9ec;word-break:break-all">${l}</a></p>
</td></tr>
<tr><td style="padding:22px 4px 0;font-size:12px;line-height:1.6;color:#6f6a62">${esc(o.pie)}<br><a href="${SITIO}" style="color:#8a847b">afterraw.app</a></td></tr>
</table></td></tr></table></body></html>`;
}

export async function enviarAfterRaw(para: string, asunto: string, html: string, texto: string, responderA?: string) {
  const key = process.env.RESEND_API_KEY;
  if (!key) throw new Error('falta RESEND_API_KEY');
  const { Resend } = await import('resend');
  const r = await new Resend(key).emails.send({
    from: process.env.AFTERRAW_FROM_EMAIL || 'After RAW <hola@afterraw.app>',
    to: para,
    subject: asunto,
    html,
    text: texto,
    ...(responderA ? { replyTo: responderA } : {}),
  });
  if (r.error) throw new Error(r.error.message);
}

/** Cuenta de Supabase Auth por email (las cuentas son pocas: alcanza con recorrer las páginas). */
export async function cuentaPorMail(email: string) {
  for (let page = 1; page <= 20; page++) {
    const { data, error } = await db().auth.admin.listUsers({ page, perPage: 1000 });
    if (error) return null;
    const u = data.users.find((x) => x.email?.toLowerCase() === email);
    if (u) return u;
    if (data.users.length < 1000) return null;
  }
  return null;
}

/** Email para elegir una contraseña nueva (enlace a afterraw.app/clave). Tira error si no se pudo mandar. */
export async function mandarEmailClave(email: string) {
  const { data } = await db().auth.admin.generateLink({ type: 'recovery', email });
  const token = data?.properties?.hashed_token;
  if (!token) throw new Error('sin enlace de recuperación');
  const link = `${SITIO}/clave?t=${encodeURIComponent(token)}`;
  await enviarAfterRaw(email, 'Elegí una contraseña nueva para After RAW', emailAfterRaw({
    kicker: 'Tu cuenta',
    titulo: 'Elegí una contraseña nueva',
    texto: 'Tocá el botón para elegir una contraseña nueva. Después usala para iniciar sesión en Lightroom y en afterraw.app. El enlace sirve una sola vez.',
    boton: 'Elegir contraseña nueva',
    link,
    pie: 'Si no pediste cambiar la contraseña, ignorá este email: la tuya sigue igual.',
  }), `Elegí una contraseña nueva para After RAW: ${link}`);
}

/** Correo donde llegan los avisos de After RAW (sugerencias). */
export const AVISOS = () => process.env.AFTERRAW_AVISOS_EMAIL || 'infocusfotografiayvideo@gmail.com';
