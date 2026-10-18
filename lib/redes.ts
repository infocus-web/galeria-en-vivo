/**
 * Instagram o web del estudio. Se guarda el usuario de Instagram sin @ (estudioluz)
 * o, si es otra página, la dirección completa (https://estudioluz.com.ar).
 */

/** Normaliza lo que escribió el fotógrafo. Devuelve null si quedó vacío y error si no se entiende. */
export function normalizarRed(entrada: string): { valor: string | null; error?: string } {
  let t = entrada.trim();
  if (!t) return { valor: null };
  if (t.length > 200) return { valor: null, error: 'El Instagram o la web es demasiado largo.' };

  // instagram.com/usuario (con o sin https, www, barra final o ?parámetros)
  const ig = t.match(/^(?:https?:\/\/)?(?:www\.)?instagram\.com\/([A-Za-z0-9._]{1,30})\/?(?:[?#].*)?$/i);
  if (ig) t = ig[1];
  // @usuario o usuario a secas
  const usuario = t.replace(/^@/, '');
  if (/^[A-Za-z0-9._]{1,30}$/.test(usuario) && !/\.(com|ar|net|org|io|app|site|photo|photography)$/i.test(usuario))
    return { valor: usuario.toLowerCase() };

  // Otra web
  const url = /^https?:\/\//i.test(t) ? t : `https://${t}`;
  try {
    const u = new URL(url);
    if (!u.hostname.includes('.')) throw new Error();
    return { valor: u.toString().replace(/\/$/, '') };
  } catch {
    return { valor: null, error: 'Revisá el Instagram o la web: escribí tu usuario (@estudioluz) o la dirección.' };
  }
}

/** Link y texto para mostrar. */
export function linkRed(valor: string) {
  if (/^https?:\/\//.test(valor)) {
    const u = new URL(valor);
    return { href: valor, texto: (u.hostname + u.pathname).replace(/^www\./, '').replace(/\/$/, ''), instagram: false };
  }
  return { href: `https://instagram.com/${valor}`, texto: `@${valor}`, instagram: true };
}
