/**
 * Dominios propios de portfolios: cada dominio muestra el portfolio (/f/<link>) de un estudio.
 * El dominio tiene que estar agregado también al proyecto de Vercel.
 * Si el estudio cambia su «Link propio» en Mi estudio, hay que actualizarlo acá.
 */
export const DOMINIOS_PORTFOLIO: Record<string, string> = {
  'pabloalderete.com': 'infocus-producciones',
};

/**
 * Dominios propios del editor de un estudio (After RAW): la portada es la página del editor
 * (/f/<link>/editor). El resto del portfolio sigue en su dominio de portfolio.
 */
export const DOMINIOS_EDITOR: Record<string, string> = {
  'afterraw.app': 'infocus-producciones',
};

function limpiar(host: string | null | undefined) {
  return (host || '').toLowerCase().split(':')[0].replace(/^www\./, '');
}

/** Link (slug) del estudio para un host, sin www. y sin puerto; null si es el dominio de la plataforma. */
export function slugDeHost(host: string | null | undefined) {
  const h = limpiar(host);
  return DOMINIOS_PORTFOLIO[h] ?? DOMINIOS_EDITOR[h] ?? null;
}

/** true si el host es el dominio propio de un editor (ej. afterraw.app). */
export function esDominioEditor(host: string | null | undefined) {
  return limpiar(host) in DOMINIOS_EDITOR;
}

/** Dominio propio del editor de un estudio, si tiene. */
export function dominioEditorDeSlug(slug: string) {
  return Object.keys(DOMINIOS_EDITOR).find((d) => DOMINIOS_EDITOR[d] === slug) ?? null;
}

/** Dominio propio de un estudio, si tiene. */
export function dominioDeSlug(slug: string) {
  return Object.keys(DOMINIOS_PORTFOLIO).find((d) => DOMINIOS_PORTFOLIO[d] === slug) ?? null;
}
