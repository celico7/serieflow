import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "app.serieflow.mobile",
  appName: "Serieflow",
  webDir: "dist",
  server: {
    androidScheme: "https",
  },
};

export default config;
