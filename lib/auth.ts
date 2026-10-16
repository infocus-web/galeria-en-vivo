// Funciona tanto en el middleware (edge) como en server actions.
export const ADMIN_COOKIE = 'galeria_admin';

export async function adminToken() {
  const pass = process.env.ADMIN_PASSWORD || '';
  const data = new TextEncoder().encode(`${pass}:galeria-en-vivo`);
  const hash = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hash))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}
