import { app, BrowserWindow, dialog, ipcMain, nativeTheme, net, powerMonitor } from 'electron'
import { join } from 'node:path'
import { serveStdio } from '@modelcontextprotocol/server/stdio'
import { McpServer } from '@modelcontextprotocol/server'
import { claimAppIdentity } from './app/AppIdentity'
import { DatabaseService } from './database/DatabaseService'
import { DatabaseMigrator } from './database/DatabaseMigrator'
import { AppServices } from './AppServices'
import { CalendarIpcController } from './ipc/CalendarIpcController'
import { GoalIpcController } from './ipc/GoalIpcController'
import { IpcController } from './ipc/IpcController'
import { IpcRouter } from './ipc/IpcRouter'
import { ReviewIpcController } from './ipc/ReviewIpcController'
import { SyncIpcController } from './ipc/SyncIpcController'
import { McpHttpService } from './mcp/McpHttpService'
import { FocusNotificationService } from './focus/FocusNotificationService'
import { FocusTimerService } from './focus/FocusTimerService'
import { FocusTrayController } from './focus/FocusTrayController'
import { ReviewScheduler } from './reviews/ReviewScheduler'
import { FocusTimerMcpTools } from './mcp/FocusTimerMcpTools'

const isMcpProcess = process.argv.includes('--mcp')
const { identity, hasApplicationLock } = claimAppIdentity(app, isMcpProcess)
if (!hasApplicationLock) app.quit()
let databaseService: DatabaseService | null = null
let mainWindow: BrowserWindow | null = null
let mcpHttpService: McpHttpService | null = null
let focusTimerService: FocusTimerService | null = null
let focusTrayController: FocusTrayController | null = null
let reviewScheduler: ReviewScheduler | null = null
let stopSync: (() => void) | null = null
let isQuitting = false
let quitCleanupStarted = false
let quitCleanupComplete = false

if (!isMcpProcess) {
  app.on('second-instance', () => {
    mainWindow?.show()
    mainWindow?.focus()
  })
}

function createMcpServer(services: AppServices): McpServer {
  const server = new McpServer({ name: identity.displayName, version: app.getVersion() })
  services.mcpTools.register(server)
  services.workspaceMcpTools.register(server)
  services.focusCalendarMcpTools.register(server)
  services.goalMcpTools.register(server)
  services.reviewMcpTools.register(server)
  if (focusTimerService) {
    new FocusTimerMcpTools(focusTimerService, services.focusDashboardService, services.workspaceService).register(server)
  }
  return server
}

async function startApplication(): Promise<void> {
  databaseService = new DatabaseService(app.getPath('userData'))
  new DatabaseMigrator(databaseService).migrate()
  const services = new AppServices(databaseService, {
    platform: process.platform,
    appVersion: app.getVersion(),
    supabaseRootCertificatePath: app.isPackaged
      ? join(process.resourcesPath, 'supabase-root-2021-ca.crt')
      : join(app.getAppPath(), 'assets/certificates/supabase-root-2021-ca.crt'),
    isOnline: () => net.isOnline(),
  })
  const focusNotifier = new FocusNotificationService(() => {
    mainWindow?.show()
    mainWindow?.focus()
  }, (workspaceId) => services.workspaceService.getWorkspace(workspaceId).name)
  focusTimerService = new FocusTimerService(services.focusSessionRepository, focusNotifier, undefined, services.localChanges.notify)
  powerMonitor.on('suspend', () => focusTimerService?.handleSystemSuspend())
  const createServer = (): McpServer => createMcpServer(services)

  if (isMcpProcess) {
    if (process.platform === 'darwin') app.dock?.hide()
    serveStdio(createServer, {
      onerror: (error) => process.stderr.write(`Dayplan MCP transport error: ${error.message}\n`),
    })
    process.stdin.once('end', () => app.quit())
    return
  }

  mcpHttpService = new McpHttpService(services.settingsService, createServer, undefined, identity.mcpHttpPort)
  await mcpHttpService.initialize()

  const trayIconPath = app.isPackaged
    ? join(process.resourcesPath, process.platform === 'darwin' ? 'dayplan-trayTemplate.png' : 'dayplan-tray.ico')
    : join(app.getAppPath(), 'assets/branding', process.platform === 'darwin' ? 'dayplan-trayTemplate.png' : 'dayplan-tray.ico')
  focusTrayController = new FocusTrayController(identity.displayName, trayIconPath, focusTimerService, services.workspaceService, () => {
    mainWindow?.show()
    mainWindow?.focus()
  }, (minutes) => {
    mainWindow?.show()
    mainWindow?.focus()
    mainWindow?.webContents.send('focus-timer:request', minutes)
  })

  const appearance = services.settingsService.getAppearance()
  const useDarkWindowBackground = appearance === 'dark' || (appearance === 'system' && nativeTheme.shouldUseDarkColors)
  mainWindow = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 860,
    minHeight: 620,
    backgroundColor: useDarkWindowBackground ? '#0e1011' : '#f6f6f3',
    title: identity.displayName,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })

  if (!app.isPackaged) {
    mainWindow.webContents.on('did-fail-load', (_event, code, description, url) => {
      process.stderr.write(`Dayplan renderer load failed (${code}): ${description} [${url}]\n`)
    })
    mainWindow.webContents.on('console-message', (details) => {
      if (details.level === 'error') process.stderr.write(`Dayplan renderer: ${details.message}\n`)
    })
    mainWindow.webContents.on('did-finish-load', () => process.stderr.write('Dayplan renderer loaded.\n'))
  }
  // The page title would otherwise replace the variant name in the title bar.
  mainWindow.on('page-title-updated', (event) => event.preventDefault())
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  mainWindow.webContents.on('will-navigate', (event) => event.preventDefault())
  new IpcController(
    services.taskService,
    services.dashboardService,
    services.settingsService,
    mcpHttpService,
    focusTimerService,
    services.focusDashboardService,
    focusNotifier,
    services.workspaceService,
    services.taskTemplateService,
  ).register(mainWindow)
  const ipcRouter = new IpcRouter(mainWindow)
  reviewScheduler = new ReviewScheduler(
    () => services.reviewService.getDueReviews(services.workspaceService.getActiveWorkspaceId()),
    (reviews) => ipcRouter.send('reviews:due-changed', reviews),
  )
  const noteChange = (): void => {
    services.syncService.publishStatus()
    services.syncScheduler.notifyLocalChange()
  }
  services.syncService.subscribe((status) => ipcRouter.send('sync:status', status))
  let lastTimerState: string | null = null
  focusTimerService.subscribe((snapshot) => {
    const state = `${snapshot.sessionId}:${snapshot.status}`
    if (lastTimerState !== null && state !== lastTimerState) noteChange()
    lastTimerState = state
  })
  stopSync = () => {
    services.syncScheduler.stop()
    services.syncService.stop()
    services.supabaseConnection.closeClient()
  }
  services.localChanges.subscribe(() => {
    ipcRouter.send('data:changed', null)
    reviewScheduler?.refresh()
    noteChange()
  })
  powerMonitor.on('resume', () => {
    reviewScheduler?.refresh()
    services.syncScheduler.notifyLocalChange()
  })
  new CalendarIpcController(services.focusCalendarService, services.dailyActivityService, services.workspaceService).register(ipcRouter)
  new GoalIpcController(services.goalService, services.workspaceService).register(ipcRouter)
  new ReviewIpcController(services.reviewService, services.workspaceService).register(ipcRouter)
  new SyncIpcController(services.syncApplicationService).register(ipcRouter)
  reviewScheduler.start()
  services.syncScheduler.start()
  mainWindow.on('close', (event) => {
    if (isQuitting) return
    event.preventDefault()
    mainWindow?.hide()
  })
  if (process.env.ELECTRON_RENDERER_URL) {
    await mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    await mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

void app.whenReady().then(async () => {
  if (hasApplicationLock) await startApplication()
}).catch((error: unknown) => {
  const message = error instanceof Error ? error.message : 'Unknown startup error.'
  process.stderr.write(`Dayplan startup failed: ${message}\n`)
  if (!isMcpProcess) dialog.showErrorBox(`${identity.displayName} could not start`, message)
  app.quit()
})

app.on('window-all-closed', () => undefined)

app.on('activate', () => {
  mainWindow?.show()
  mainWindow?.focus()
})

app.on('before-quit', (event) => {
  if (quitCleanupComplete) {
    ipcMain.removeAllListeners()
    databaseService?.close()
    return
  }
  event.preventDefault()
  if (quitCleanupStarted) return
  quitCleanupStarted = true
  isQuitting = true
  if (isMcpProcess) focusTimerService?.dispose()
  else focusTimerService?.shutdown()
  reviewScheduler?.stop()
  stopSync?.()
  focusTrayController?.destroy()
  focusTrayController = null
  void (async () => {
    try {
      await mcpHttpService?.shutdown()
    } catch {
      process.stderr.write('Dayplan could not stop the MCP HTTP server cleanly.\n')
    } finally {
      ipcMain.removeAllListeners()
      databaseService?.close()
      quitCleanupComplete = true
      app.quit()
    }
  })()
})
