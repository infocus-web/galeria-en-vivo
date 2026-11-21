/**
 * Dominios propios de portfolios: cada dominio muestra el portfolio (/f/<link>) de un estudio.
 * El dominio tiene que estar agregado también al proyecto de Vercel.
 * Si el estudio cambia su «Link propio» en Mi estudio, hay que actualizarlo acá.
 */
export const DOMINIOS_PORTFOLIO: Record<string, string> = {
  'pabloalderete.com': 'infocus-producciones',
};

/** Link (slug) del estudio para un host, sin www. y sin puerto; null si es el dominio de la plataforma. */
export function slugDeHost(host: string | null | undefined) {
  const h = (host || '').toLowerCase().split(':')[0].replace(/^www\./, '');
  return DOMINIOS_PORTFOLIO[h] ?? null;
}

/** Dominio propio de un estudio, si tiene. */
export function dominioDeSlug(slug: string) {
  return Object.keys(DOMINIOS_PORTFOLIO).find((d) => DOMINIOS_PORTFOLIO[d] === slug) ?? null;
}
