/** @type {import('next').NextConfig} */
const nextConfig = {
  // Los logos se suben desde el panel admin con server actions
  experimental: { serverActions: { bodySizeLimit: '6mb' } },
  poweredByHeader: false,
  // La tipografía de la marca de agua tiene que viajar con la función que procesa las fotos en venta
  outputFileTracingIncludes: {
    '/api/upload': ['./lib/fuentes/**/*'],
    '/api/evento/*/marca': ['./lib/fuentes/**/*'],
    '/api/evento/*/difuminado': ['./lib/fuentes/**/*'],
    '/api/e/*/lupa/*': ['./lib/fuentes/**/*'],
  },
};

export default nextConfig;
