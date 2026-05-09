import React from "react";
import ReactDOM from "react-dom/client";
import { PixelCSSVars } from "./game/PixelTheme";
import { PhaserGame } from "./game/PhaserGame";
import "./index.css";

const style = document.createElement("style");
style.textContent = PixelCSSVars;
document.head.appendChild(style);

const rootEl = document.getElementById("root");
if (!rootEl) {
  throw new Error("Missing #root element");
}

ReactDOM.createRoot(rootEl).render(
  <React.StrictMode>
    <PhaserGame />
  </React.StrictMode>,
);
