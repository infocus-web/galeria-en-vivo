/** @type {import('next').NextConfig} */
const nextConfig = {
  // Los logos se suben desde el panel admin con server actions
  experimental: { serverActions: { bodySizeLimit: '6mb' } },
  poweredByHeader: false,
};

export default nextConfig;
