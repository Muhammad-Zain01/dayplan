import { defineConfig } from 'vitest/config'

const shared = {
  environment: 'node',
  restoreMocks: true,
  clearMocks: true,
} as const

export default defineConfig({
  test: {
    projects: [
      { test: { ...shared, name: 'unit', include: ['src/**/*.test.ts'], exclude: ['src/**/*.dst.test.ts'] } },
      // Runs in a time zone with daylight saving, whatever the computer uses.
      { test: { ...shared, name: 'dst', include: ['src/**/*.dst.test.ts'], env: { TZ: 'America/New_York' } } },
    ],
  },
})
