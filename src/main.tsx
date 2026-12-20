import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { registerReversiServiceWorker } from "./pwa";
import "./styles.css";

createRoot(document.getElementById("root")!).render(<App />);

if (import.meta.env.PROD) registerReversiServiceWorker();
