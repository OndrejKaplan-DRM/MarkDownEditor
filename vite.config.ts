import { createHash } from 'node:crypto'
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'

export default defineConfig({
  base: './',
  plugins: [
    react(),
    viteSingleFile(),
    {
      name: 'folio-offline-policy',
      enforce: 'post',
      apply: 'build',
      generateBundle: {
        order: 'post',
        handler(_, bundle) {
          const entry = bundle['index.html']
          if (
            Object.keys(bundle).length !== 1 ||
            entry?.type !== 'asset' ||
            typeof entry.source !== 'string'
          )
            throw new Error('Expected one self-contained HTML file')
          const scripts = [...entry.source.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)]
          if (scripts.length !== 1 || !scripts[0][1]) throw new Error('Expected one inline script')
          const hash = createHash('sha256')
            .update(scripts[0][1].replace(/\r\n?/g, '\n'))
            .digest('base64')
          const policy = [
            "default-src 'none'",
            "base-uri 'none'",
            "form-action 'none'",
            "frame-src 'self' blob:",
            "style-src 'unsafe-inline'",
            'font-src data:',
            'img-src data: blob:',
            "script-src 'sha256-" + hash + "'",
          ].join('; ')
          entry.source = entry.source.replace(
            '<title>',
            '<meta http-equiv="Content-Security-Policy" content="' + policy + '">\n    <title>',
          )
        },
      },
    },
  ],
  test: { css: true, include: ['tests/**/*.test.ts'] },
})
