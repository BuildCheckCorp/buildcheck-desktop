/** User settings of the desktop client, stored as JSON in the Electron userData folder. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

export interface WindowBounds {
  width: number;
  height: number;
  x?: number;
  y?: number;
  maximized?: boolean;
}

export interface Settings {
  apiBaseUrl: string;
  window: WindowBounds;
}

export const DEFAULT_API_URL = "https://localhost";
export const MIN_WIDTH = 1080;
export const MIN_HEIGHT = 680;

export function defaultSettings(defaultApiUrl: string = DEFAULT_API_URL): Settings {
  return { apiBaseUrl: defaultApiUrl, window: { width: 1360, height: 860 } };
}

/**
 * Validate and canonicalize an API address typed by the user.
 * Returns the origin (scheme://host[:port]) or throws an Error with a Russian message.
 */
export function normalizeApiUrl(input: string): string {
  const raw = input.trim();
  if (!raw) {
    throw new Error("Укажите адрес сервера");
  }
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    throw new Error("Адрес сервера указан неверно");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new Error("Адрес должен начинаться с https:// или http://");
  }
  if (url.username || url.password) {
    throw new Error("Адрес не должен содержать логин и пароль");
  }
  if (url.protocol === "http:" && !isLocalHost(url.hostname)) {
    throw new Error("Незащищённое соединение (http) разрешено только для локального сервера");
  }
  return url.origin;
}

export function isLocalHost(hostname: string): boolean {
  const host = hostname.replace(/^\[|\]$/g, "").toLowerCase();
  return host === "localhost" || host === "127.0.0.1" || host === "::1";
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Is enough of the window on one of the displays for the user to grab it?
 * (At least 100 x 50 px of it, including the title bar row, must be inside a work area.)
 */
export function isPositionVisible(window: Rect, workAreas: Rect[]): boolean {
  return workAreas.some((area) => {
    const overlapX = Math.min(window.x + window.width, area.x + area.width) - Math.max(window.x, area.x);
    const titleBarInside = window.y >= area.y - 10 && window.y <= area.y + area.height - 50;
    return overlapX >= 100 && titleBarInside;
  });
}

function sanitizeBounds(value: unknown, fallback: WindowBounds): WindowBounds {
  if (!value || typeof value !== "object") {
    return fallback;
  }
  const v = value as Record<string, unknown>;
  const num = (x: unknown): number | undefined => (typeof x === "number" && Number.isFinite(x) ? Math.round(x) : undefined);
  return {
    width: Math.max(MIN_WIDTH, num(v.width) ?? fallback.width),
    height: Math.max(MIN_HEIGHT, num(v.height) ?? fallback.height),
    x: num(v.x),
    y: num(v.y),
    maximized: v.maximized === true,
  };
}

/** Read settings; a missing or damaged file silently falls back to defaults. */
export function loadSettings(file: string, defaultApiUrl: string = DEFAULT_API_URL): Settings {
  const defaults = defaultSettings(defaultApiUrl);
  if (!existsSync(file)) {
    return defaults;
  }
  try {
    const data = JSON.parse(readFileSync(file, "utf-8")) as Record<string, unknown>;
    let apiBaseUrl = defaults.apiBaseUrl;
    if (typeof data.apiBaseUrl === "string") {
      try {
        apiBaseUrl = normalizeApiUrl(data.apiBaseUrl);
      } catch {
        apiBaseUrl = defaults.apiBaseUrl;
      }
    }
    return { apiBaseUrl, window: sanitizeBounds(data.window, defaults.window) };
  } catch {
    return defaults;
  }
}

export function saveSettings(file: string, settings: Settings): void {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(settings, null, 2), "utf-8");
}
