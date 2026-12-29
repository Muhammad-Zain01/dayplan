import type { BrowserWindow } from 'electron'

type IpcHandler = (event: { sender: unknown }, input?: unknown) => unknown

/** Stands in for Electron's `ipcMain`. Use with `vi.mock('electron', () => ({ ipcMain: ipcHarness.ipcMain }))`. */
export class IpcHarness {
  readonly handlers = new Map<string, IpcHandler>()
  readonly sent: Array<{ channel: string; payload: unknown }> = []
  private readonly webContents = { send: (channel: string, payload: unknown): void => { this.sent.push({ channel, payload }) } }
  readonly window = { webContents: this.webContents, isDestroyed: () => false, once: () => undefined } as unknown as BrowserWindow
  readonly ipcMain = { handle: (channel: string, handler: IpcHandler): void => { this.handlers.set(channel, handler) } }

  async invoke(channel: string, input?: unknown, sender: unknown = this.webContents): Promise<unknown> {
    const handler = this.handlers.get(channel)
    if (!handler) throw new Error(`No handler for ${channel}`)
    return handler({ sender }, input)
  }
}
