/** @type {import('next').NextConfig} */
const nextConfig = {
  webpack(config, { isServer, nextRuntime }) {
    // Next 14 cannot bundle Prisma 8's ESM graph. Node 24 loads these directly.
    if (isServer && nextRuntime === 'nodejs') {
      config.externals.unshift({
        '@prisma/orm-postgres/runtime': 'commonjs @prisma/orm-postgres/runtime',
        '@prisma/orm-postgres/static': 'commonjs @prisma/orm-postgres/static',
        'temporal-polyfill': 'commonjs temporal-polyfill',
        pg: 'commonjs pg'
      })
    }
    return config
  }
}
export default nextConfig
