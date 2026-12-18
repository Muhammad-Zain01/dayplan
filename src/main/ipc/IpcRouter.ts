import { ipcMain, type BrowserWindow, type IpcMainInvokeEvent } from 'electron'
import type * as z from 'zod/v4'

type Handler<T> = (event: IpcMainInvokeEvent, input?: unknown) => Promise<T> | T

/** Registers handlers that only answer the application window. */
export class IpcRouter {
  constructor(private readonly window: BrowserWindow) {}

  handle<T>(channel: string, handler: Handler<T>): void {
    ipcMain.handle(channel, (event, input?: unknown) => {
      if (event.sender !== this.window.webContents) throw new Error('Unauthorized application request.')
      return handler(event, input)
    })
  }

  send(channel: string, payload: unknown): void {
    if (!this.window.isDestroyed()) this.window.webContents.send(channel, payload)
  }
}

/** Validates a payload and reports the first problem as a readable message. */
export function parseInput<Schema extends z.ZodType>(schema: Schema, input: unknown): z.output<Schema> {
  const result = schema.safeParse(input)
  if (!result.success) throw new Error(result.error.issues[0]?.message ?? 'The request is invalid.')
  return result.data
}
