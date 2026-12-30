import { withPayload } from '@payloadcms/next/withPayload'
import type { NextConfig } from 'next'
import path from 'path'
import { fileURLToPath } from 'url'

const __filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(__filename)

const nextConfig: NextConfig = {
  output: 'standalone',
  // Otherwise `next dev` writes its own instructions into AGENTS.md.
  agentRules: false,
  experimental: { agentUpgrade: false },
  // sharp keeps its own native module (not bundled) ...
  serverExternalPackages: ['sharp'],
  // ... but even so, the `output: 'standalone'` file tracer can't follow
  // sharp's runtime dlopen of the libvips .so, so it gets pruned from the
  // standalone build and sharp crashes on first use. Force-include it.
  outputFileTracingIncludes: {
    '/**': [
      './node_modules/.pnpm/@img+sharp-libvips-*/**/*',
      // read at runtime by `src/lib/areas.ts`, so the tracer cannot see it.
      './data/out/circos.geojson',
    ],
  },
  images: {
    localPatterns: [
      {
        pathname: '/api/media/file/**',
      },
    ],
  },
  async redirects() {
    return [
      {
        source: '/',
        destination: '/fr',
        permanent: false,
      },
    ]
  },
  webpack: (webpackConfig) => {
    webpackConfig.resolve.extensionAlias = {
      '.cjs': ['.cts', '.cjs'],
      '.js': ['.ts', '.tsx', '.js', '.jsx'],
      '.mjs': ['.mts', '.mjs'],
    }

    return webpackConfig
  },
  turbopack: {
    root: path.resolve(dirname),
  },
}

export default withPayload(nextConfig, { devBundleServerPackages: false })
