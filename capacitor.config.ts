import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "in.ridemate.campus",
  appName: "RideMate",
  webDir: "public",
  server: {
    url: process.env.CAPACITOR_SERVER_URL || "https://ridemate-rho.vercel.app",
    cleartext: false,
    androidScheme: "https",
  },
  android: {
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
};

export default config;
