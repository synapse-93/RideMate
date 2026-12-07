"use client";

import { Capacitor } from "@capacitor/core";
import { StatusBar, Style } from "@capacitor/status-bar";

export async function syncNativeStatusBar(
  theme: "light" | "dark"
): Promise<void> {
  if (
    typeof window === "undefined" ||
    !Capacitor.isNativePlatform() ||
    !Capacitor.isPluginAvailable("StatusBar")
  ) {
    return;
  }

  try {
    await StatusBar.setOverlaysWebView({ overlay: false });
    await StatusBar.setStyle({
      style: theme === "dark" ? Style.Dark : Style.Light,
    });
    await StatusBar.setBackgroundColor({
      color: theme === "dark" ? "#000000" : "#F5F5F7",
    });
  } catch {
    // Ignore on platforms where StatusBar API is partially restricted
  }
}
