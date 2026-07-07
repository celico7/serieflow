/// <reference types="vite/client" />

import type { SerieflowBootstrap } from "./domain/types";

declare global {
  interface Window {
    SERIEFLOW_BOOTSTRAP?: SerieflowBootstrap;
  }
}
