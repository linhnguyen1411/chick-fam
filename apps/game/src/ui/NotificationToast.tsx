import type { CSSProperties, ReactElement } from "react";
import { useToastStore } from "../stores/toastStore";

const containerStyle: CSSProperties = {
  position: "fixed",
  top: 52,
  right: 0,
  zIndex: 200,
  display: "flex",
  flexDirection: "column",
  gap: 4,
  pointerEvents: "none",
};

export function NotificationToast(): ReactElement {
  const toasts = useToastStore((s) => s.toasts);

  return (
    <div style={containerStyle}>
      {toasts.map((toast) => (
        <div
          key={toast.id}
          style={{
            background: "var(--px-bg-panel)",
            border: "2px solid " + getToastBorder(toast.type),
            padding: "8px 12px",
            fontFamily: "var(--px-font)",
            fontSize: "10px",
            color: getToastColor(toast.type),
            minWidth: "200px",
            animation: "slideIn 0.1s steps(4)",
          }}
        >
          {getToastPrefix(toast.type)} {toast.message}
        </div>
      ))}
    </div>
  );
}

function getToastBorder(type: string): string {
  const map: Record<string, string> = {
    success: "#4caf50",
    error: "#ff4444",
    info: "#4a9eff",
    warning: "#ff8c00",
  };
  return map[type] ?? "#4a9eff";
}

function getToastColor(type: string): string {
  const map: Record<string, string> = {
    success: "#4caf50",
    error: "#ff4444",
    info: "#ffffff",
    warning: "#ff8c00",
  };
  return map[type] ?? "#ffffff";
}

function getToastPrefix(type: string): string {
  const map: Record<string, string> = {
    success: "[OK]",
    error: "[ERR]",
    info: "[i]",
    warning: "[!]",
  };
  return map[type] ?? "[i]";
}
