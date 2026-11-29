import { defineConfig } from 'vitest/config'
export default defineConfig({ test: { include: ['src/analytics/**/*.test.ts', 'src/server/**/*.test.ts'], environment: 'node' } })
