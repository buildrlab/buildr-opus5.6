import type { GameEvents } from './types';

type Handler<K extends keyof GameEvents> = (payload: GameEvents[K]) => void;

export class EventBus {
  private handlers = new Map<keyof GameEvents, Set<Handler<any>>>();

  /** Returns a function that removes the handler. */
  on<K extends keyof GameEvents>(name: K, handler: Handler<K>): () => void {
    let set = this.handlers.get(name);
    if (!set) this.handlers.set(name, (set = new Set()));
    set.add(handler);
    return () => set.delete(handler);
  }

  emit<K extends keyof GameEvents>(name: K, payload: GameEvents[K]): void {
    this.handlers.get(name)?.forEach((h) => h(payload));
  }
}
