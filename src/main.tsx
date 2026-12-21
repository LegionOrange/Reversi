import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import FeltProbe from "./FeltProbe";
import { registerReversiServiceWorker } from "./pwa";
import "./styles.css";

const probeKind = new URLSearchParams(window.location.search).get("felt-probe");
createRoot(document.getElementById("root")!).render(
  probeKind ? <FeltProbe kind={probeKind as "basic" | "minimal" | "standard" | "physical" | "studio-noshadow" | "studio"} /> : <App />,
);

if (import.meta.env.PROD) registerReversiServiceWorker();
