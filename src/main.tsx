import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";
import "./inky.css";
import { installOverlayScrollbars } from "./lib/overlayScroll";

installOverlayScrollbars(document);

const root = createRoot(document.getElementById("root")!);
// The website asks who you are before it opens the app.
const start = import.meta.env.MODE === "site" ? import("./site/Site").then((m) => m.Site) : import("./App").then((m) => m.default);
void start.then((Start) =>
  root.render(
    <StrictMode>
      <Start />
    </StrictMode>,
  ),
);
