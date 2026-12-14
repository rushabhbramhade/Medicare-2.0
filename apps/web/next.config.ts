import type { NextConfig } from 'next';

const apiTarget = process.env.API_PROXY_TARGET || 'http://localhost:12001';

const nextConfig: NextConfig = {
  async redirects() {
    return [{ source: '/settings/notifications', destination: '/emergency', permanent: false }];
  },
  async rewrites() {
    return [{ source: '/backend/:path*', destination: `${apiTarget}/api/v1/:path*` }];
  },
};

export default nextConfig;
