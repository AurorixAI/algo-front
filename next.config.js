const path = require('path')

// Uzbek build (UZ_SPEC §7): the same sources, translated at build time by i18n/loader.cjs. Only with ALGO_LANG=uz;
// the Russian build has no loader and no extra setting.
const uz = process.env.ALGO_LANG === 'uz'

const nextConfig = {
  reactStrictMode: true,
  output: 'standalone',
  // The E2E harness (e2e/scripts/run.mjs) builds into its own directory, so it never overwrites the `.next`
  // of a running `next dev` / a normal `npm run build`. Unset = the default `.next`, i.e. nothing changes.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  ...(uz
    ? {
        env: { NEXT_PUBLIC_ALGO_LANG: 'uz' },
        webpack(config) {
          config.module.rules.unshift({
            test: /\.tsx?$/,
            include: [path.join(__dirname, 'src')],
            enforce: 'pre',
            use: [{
              loader: path.join(__dirname, 'i18n/loader.cjs'),
              // UZ_MARK=0: a message with no Uzbek text stays Russian instead of ⟦…⟧; UZ_STRICT=1: it fails the build.
              options: { mark: process.env.UZ_MARK !== '0', strict: process.env.UZ_STRICT === '1' },
            }],
          })
          return config
        },
      }
    : {}),
}

module.exports = nextConfig
