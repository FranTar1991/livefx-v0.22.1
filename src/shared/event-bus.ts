/**
 * Small in-process event bus.
 * Modules publish domain events; UI windows subscribe through the main process.
 */
export class EventBus<T> {
  private listeners = new Set<(event: T) => void>();

  subscribe(listener: (event: T) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  emit(event: T): void {
    for (const listener of this.listeners) listener(event);
  }
}