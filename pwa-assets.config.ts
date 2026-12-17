import { defineConfig, minimal2023Preset as preset } from '@vite-pwa/assets-generator/config'

export default defineConfig({
  preset: {
    ...preset,
    maskable: { ...preset.maskable, resizeOptions: { background: '#059669' } },
    apple: { ...preset.apple, resizeOptions: { background: '#059669' } },
  },
  images: ['public/icon.svg'],
})
