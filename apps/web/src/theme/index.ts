import "@fontsource/source-serif-4/600.css";
import "@fontsource/source-sans-3/400.css";
import "@fontsource/source-sans-3/600.css";
import "@fontsource/ibm-plex-mono/400.css";
import "./theme.css";
import { showColourMode } from "./colourMode.ts";

export { setColourMode, useColourMode, type ColourMode } from "./colourMode.ts";

showColourMode();
