"use client";

/** The parts of the Telegram Mini App API (telegram-web-app.js) PinChat uses. */
type LocationData = { latitude: number; longitude: number; horizontal_accuracy: number | null } | null;
export type TelegramWebApp = {
  initData: string;
  platform: string;
  ready(): void;
  expand(): void;
  isVersionAtLeast(v: string): boolean;
  setHeaderColor?(color: string): void;
  setBackgroundColor?(color: string): void;
  disableVerticalSwipes?(): void;
  BackButton: { show(): void; hide(): void; onClick(cb: () => void): void; offClick(cb: () => void): void };
  HapticFeedback?: { impactOccurred(style: "light" | "medium" | "heavy"): void; notificationOccurred(t: "error" | "success" | "warning"): void };
  LocationManager?: {
    isInited: boolean;
    isLocationAvailable: boolean;
    isAccessRequested: boolean;
    isAccessGranted: boolean;
    init(cb?: () => void): void;
    getLocation(cb: (data: LocationData) => void): void;
    openSettings(): void;
  };
};

declare global {
  interface Window {
    Telegram?: { WebApp?: TelegramWebApp };
  }
}

/** The Mini App object, or null when PinChat runs in a normal browser. */
export function tg(): TelegramWebApp | null {
  if (typeof window === "undefined") return null;
  const app = window.Telegram?.WebApp;
  return app && app.initData ? app : null;
}

export function telegramInitData() {
  return tg()?.initData ?? "";
}

export function initTelegram() {
  const app = tg();
  if (!app) return;
  app.ready();
  app.expand();
  app.setHeaderColor?.("#0a0c0f");
  app.setBackgroundColor?.("#0a0c0f");
  // Stop swipe-down from closing the app while panning the map.
  if (app.isVersionAtLeast("7.7")) app.disableVerticalSwipes?.();
}

export function haptic(kind: "light" | "success" | "error") {
  const h = tg()?.HapticFeedback;
  if (!h) return;
  if (kind === "light") h.impactOccurred("light");
  else h.notificationOccurred(kind);
}
