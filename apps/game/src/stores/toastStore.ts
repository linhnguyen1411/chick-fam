import { create } from "zustand";

export type ToastType = "success" | "error" | "info" | "warning";

export interface Toast {
  id: string;
  type: ToastType;
  message: string;
}

interface ToastState {
  toasts: Toast[];
  pushToast: (toast: Omit<Toast, "id">) => void;
  removeToast: (id: string) => void;
}

const AUTO_DISMISS_MS = 4000;

let counter = 0;
function nextId(): string {
  counter += 1;
  return `t_${Date.now()}_${counter}`;
}

export const useToastStore = create<ToastState>((set, get) => ({
  toasts: [],
  pushToast: (toast) => {
    const id = nextId();
    set((state) => ({ toasts: [...state.toasts, { ...toast, id }] }));
    if (typeof window !== "undefined") {
      window.setTimeout(() => { get().removeToast(id); }, AUTO_DISMISS_MS);
    }
  },
  removeToast: (id) =>
    { set((state) => ({
      toasts: state.toasts.filter((t) => t.id !== id),
    })); },
}));

export function pushToast(toast: Omit<Toast, "id">): void {
  useToastStore.getState().pushToast(toast);
}
