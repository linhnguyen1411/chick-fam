export type Mission = { id: string; text: string; done: boolean };

export type EventBusEvents = {
  "hud-update": { ftkBalance: number; level: number; streak: number };
  "missions-update": Mission[];
  "open-inventory": undefined;
  "close-inventory": undefined;
  "open-notif": undefined;
  "open-farm-switcher": undefined;
};

type Listener<T> = (payload: T) => void;

type EmitArgs<E extends keyof EventBusEvents> = EventBusEvents[E] extends undefined
  ? [] | [undefined]
  : [EventBusEvents[E]];

class TypedEventBus {
  private listeners = new Map<keyof EventBusEvents, Set<(p: unknown) => void>>();

  on<E extends keyof EventBusEvents>(event: E, fn: Listener<EventBusEvents[E]>): () => void {
    const wrap = fn as (p: unknown) => void;
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(wrap);
    return () => this.off(event, fn);
  }

  off<E extends keyof EventBusEvents>(event: E, fn: Listener<EventBusEvents[E]>): void {
    this.listeners.get(event)?.delete(fn as (p: unknown) => void);
  }

  emit<E extends keyof EventBusEvents>(event: E, ...args: EmitArgs<E>): void {
    const payload = (args as unknown[])[0];
    this.listeners.get(event)?.forEach((l) => l(payload));
  }
}

export const EventBus = new TypedEventBus();
