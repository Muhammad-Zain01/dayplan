/** Removes the wrapper Electron adds to errors that cross from the main process. */
export function errorMessage(caught: unknown, fallback: string): string {
  if (!(caught instanceof Error)) return fallback
  return caught.message.replace(/^Error invoking remote method '[^']+': (?:[A-Za-z]*Error: )?/, '') || fallback
}
