import path from 'node:path'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: {
    alias: {
      '@shared': path.join(import.meta.dirname, 'shared'),
      '@': path.join(import.meta.dirname, 'src'),
      'react-native': path.join(import.meta.dirname, 'tests/react-native.ts'),
    },
  },
  test: { include: ['tests/**/*.test.ts'] },
})
