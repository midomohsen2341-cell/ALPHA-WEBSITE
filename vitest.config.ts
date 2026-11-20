import { defineConfig } from 'vitest/config'
import path from 'node:path'

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    globals: true,
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
      // `server-only` throws without the react-server condition; under vitest the
      // importing modules are server code, so a no-op stand-in is enough.
      'server-only': path.resolve(__dirname, './src/test/server-only.ts'),
    },
  },
})
