import type { NextConfig } from "next";

const securityHeaders = [
  { key: 'X-DNS-Prefetch-Control', value: 'on' },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
]

const nextConfig: NextConfig = {
  images: {
    // Loader propio: sirve versiones pre-generadas (400/800/1600) desde Supabase Storage.
    // No usa el optimizador de Vercel, así que no consume su cuota de transformaciones.
    loader: 'custom',
    loaderFile: './lib/image-loader.ts',
    deviceSizes: [400, 800, 1600],
    imageSizes: [200],
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'srpdfpntoedwpiwlspwo.supabase.co',
        pathname: '/storage/v1/object/public/**',
      },
    ],
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: securityHeaders,
      },
    ]
  },
};

export default nextConfig;
