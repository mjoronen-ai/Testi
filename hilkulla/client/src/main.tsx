import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/sofia-sans";
import "@fontsource-variable/sofia-sans-extra-condensed";
import "./styles/base.css";

const path = window.location.pathname;
const player = /^\/liity(?:\/([^/]*))?\/?$/.exec(path);

/** The two halves are loaded separately, so that a phone does not download the host's screens. */
const view = player
  ? import("./player/PlayerApp.tsx").then(({ PlayerApp }) => <PlayerApp initialCode={(player[1] ?? "").toUpperCase()} />)
  : import("./host/HostApp.tsx").then(({ HostApp }) => <HostApp />);

view.then((app) => createRoot(document.getElementById("root")!).render(<StrictMode>{app}</StrictMode>));
