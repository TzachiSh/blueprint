import "@fontsource-variable/inter/wght.css";
import "@fontsource-variable/heebo/wght.css";
import "@fontsource/ibm-plex-mono/latin-400.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { begin } from "./blueprint.ts";
import { Catches } from "./broke.tsx";
import { Page } from "./page.tsx";
import "./style.css";

begin();
createRoot(document.getElementById("page")!).render(
  <StrictMode>
    <Catches><Page /></Catches>
  </StrictMode>,
);
