import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

export type AppVariant = 'production' | 'test'

export interface AppIdentity {
  variant: AppVariant
  displayName: string
  /** Name Electron uses for its own per-app data, such as the OS key store entry. */
  applicationName: string
  dataDirectoryName: string
  mcpHttpPort: number
}

export const PRODUCTION_IDENTITY: AppIdentity = {
  variant: 'production',
  displayName: 'Dayplan',
  applicationName: 'DayPlan',
  dataDirectoryName: 'DayPlan',
  mcpHttpPort: 47631,
}

export const TEST_IDENTITY: AppIdentity = {
  variant: 'test',
  displayName: 'Dayplan Test',
  applicationName: 'DayPlan Test',
  dataDirectoryName: 'DayPlan Test',
  mcpHttpPort: 47632,
}

export interface IdentityHost {
  readonly isPackaged: boolean
  getAppPath(): string
  getPath(name: 'appData'): string
  setName(name: string): void
  setPath(name: 'userData', path: string): void
  requestSingleInstanceLock(): boolean
}

export interface ClaimedIdentity {
  identity: AppIdentity
  userDataPath: string
  hasApplicationLock: boolean
}

/** Only a packaged build that says it is the production app may use the real data folder. */
export function resolveAppIdentity(isPackaged: boolean, declaredVariant: unknown): AppIdentity {
  return isPackaged && declaredVariant === 'production' ? PRODUCTION_IDENTITY : TEST_IDENTITY
}

export function readDeclaredVariant(appPath: string): unknown {
  try {
    const metadata: unknown = JSON.parse(readFileSync(join(appPath, 'package.json'), 'utf8'))
    return metadata && typeof metadata === 'object' && 'dayplanVariant' in metadata ? metadata.dayplanVariant : undefined
  } catch {
    return undefined
  }
}

/**
 * Selects the data folder before anything opens it. The test app switches folders before it asks for
 * the single-instance lock, so it never shares the installed app's lock. Production keeps its original
 * order (lock first, then folder) so upgrades behave exactly as before.
 */
export function claimAppIdentity(
  host: IdentityHost,
  isMcpProcess: boolean,
  readVariant: (appPath: string) => unknown = readDeclaredVariant,
  createDirectory: (path: string) => void = (path) => { mkdirSync(path, { recursive: true }) },
): ClaimedIdentity {
  const identity = resolveAppIdentity(host.isPackaged, readVariant(host.getAppPath()))
  const userDataPath = join(host.getPath('appData'), identity.dataDirectoryName)
  const selectDataFolder = (): void => {
    host.setName(identity.applicationName)
    createDirectory(userDataPath)
    host.setPath('userData', userDataPath)
  }
  if (identity.variant === 'test') selectDataFolder()
  const hasApplicationLock = isMcpProcess || host.requestSingleInstanceLock()
  if (identity.variant === 'production') selectDataFolder()
  return { identity, userDataPath, hasApplicationLock }
}
