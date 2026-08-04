import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

const pixiReactTestStub = fileURLToPath(
  new URL('./apps/web/src/test/pixiReactStub.tsx', import.meta.url),
)

export default defineConfig({
  resolve: {
    alias: {
      '@pixi/react': pixiReactTestStub,
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: [fileURLToPath(new URL('./apps/web/src/test/setup.ts', import.meta.url))],
    include: ['**/*.{test,spec}.{ts,tsx}'],
    exclude: ['node_modules', 'e2e'],
  },
})
