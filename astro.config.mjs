// @ts-check
import { defineConfig } from 'astro/config';

// Static site. Spanish lives at "/", English at "/en/".
export default defineConfig({
  devToolbar: { enabled: false },
  vite: { build: { assetsInlineLimit: 0 } }, // sin scripts dentro del HTML: lo exige la CSP de netlify.toml
  site: 'https://miga-y-lena-demo.netlify.app',
  i18n: {
    defaultLocale: 'es',
    locales: ['es', 'en'],
    routing: { prefixDefaultLocale: false },
  },
});
