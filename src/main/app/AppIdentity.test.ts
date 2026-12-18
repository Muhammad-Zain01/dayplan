import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import packageMetadata from '../../../package.json'
import { claimAppIdentity, PRODUCTION_IDENTITY, readDeclaredVariant, resolveAppIdentity, TEST_IDENTITY } from './AppIdentity'

const APP_DATA = join('/', 'app-data')
let directory: string | null = null

afterEach(() => {
  if (directory) rmSync(directory, { recursive: true, force: true })
  directory = null
})

function claim(isPackaged: boolean, variant: unknown, isMcpProcess = false) {
  const calls: string[] = []
  const result = claimAppIdentity({
    isPackaged,
    getAppPath: () => '/app',
    getPath: () => APP_DATA,
    setName: (name) => { calls.push(`name:${name}`) },
    setPath: (_name, path) => { calls.push(`path:${path}`) },
    requestSingleInstanceLock: () => { calls.push('lock'); return true },
  }, isMcpProcess, () => variant, (path) => { calls.push(`mkdir:${path}`) })
  return { calls, result }
}

describe('app identity', () => {
  it('uses the real data folder only for a packaged production build', () => {
    expect(resolveAppIdentity(true, 'production')).toBe(PRODUCTION_IDENTITY)
    for (const [isPackaged, variant] of [[false, 'production'], [false, undefined], [true, 'test'], [true, undefined], [true, 'Production'], [true, 1]] as const) {
      expect(resolveAppIdentity(isPackaged, variant)).toBe(TEST_IDENTITY)
    }
  })

  it('keeps the production folder, lock order, and port unchanged', () => {
    const { calls, result } = claim(true, 'production')
    const path = join(APP_DATA, 'DayPlan')
    expect(result).toEqual({ identity: PRODUCTION_IDENTITY, userDataPath: path, hasApplicationLock: true })
    expect(calls).toEqual(['lock', 'name:DayPlan', `mkdir:${path}`, `path:${path}`])
    expect(PRODUCTION_IDENTITY.mcpHttpPort).toBe(47631)
  })

  it('selects the test folder before asking for the lock', () => {
    const { calls, result } = claim(false, 'production')
    const path = join(APP_DATA, 'DayPlan Test')
    expect(result.userDataPath).toBe(path)
    expect(calls).toEqual(['name:DayPlan Test', `mkdir:${path}`, `path:${path}`, 'lock'])
  })

  it('isolates a test --mcp process, which skips the lock', () => {
    const { calls, result } = claim(true, 'test', true)
    expect(result).toMatchObject({ userDataPath: join(APP_DATA, 'DayPlan Test'), hasApplicationLock: true })
    expect(calls).not.toContain('lock')
  })

  it('shares no folder or port between the two variants', () => {
    expect(TEST_IDENTITY.dataDirectoryName.toLowerCase()).not.toBe(PRODUCTION_IDENTITY.dataDirectoryName.toLowerCase())
    expect(TEST_IDENTITY.mcpHttpPort).not.toBe(PRODUCTION_IDENTITY.mcpHttpPort)
  })

  it('reads the variant from package metadata and treats missing or broken metadata as unknown', () => {
    directory = mkdtempSync(join(tmpdir(), 'dayplan-identity-'))
    expect(readDeclaredVariant(directory)).toBeUndefined()
    writeFileSync(join(directory, 'package.json'), '{broken')
    expect(readDeclaredVariant(directory)).toBeUndefined()
    writeFileSync(join(directory, 'package.json'), '{"dayplanVariant":"test"}')
    expect(readDeclaredVariant(directory)).toBe('test')
    expect(packageMetadata.dayplanVariant).toBe('production')
  })
})
