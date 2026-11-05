import { ImagePasteSupport } from "./shared/images/image-paste";
import React from "react";
import { createRoot } from "react-dom/client";
import App from "./app/App";
import { AppErrorBoundary } from "./components/AppErrorBoundary";
import "./styles/styles.css";
import "./features/settings/settings-layout.css";

import { installMcpControl } from "./app/mcp-control";

const disposeMcp = installMcpControl();
if (import.meta.hot) import.meta.hot.dispose(disposeMcp);

window.addEventListener("unhandledrejection", (event) => {
  console.error("[unhandledrejection]", event.reason);
});

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <AppErrorBoundary scope="app" root>
      <ImagePasteSupport />
      <App />
    </AppErrorBoundary>
  </React.StrictMode>,
);
