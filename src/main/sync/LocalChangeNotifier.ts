/** Tells interested parts of the app that local data was saved. It carries no record contents. */
export class LocalChangeNotifier {
  private readonly listeners = new Set<() => void>()

  readonly notify = (): void => {
    for (const listener of this.listeners) listener()
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }
}
