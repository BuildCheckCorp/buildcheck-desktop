/**
 * BuildCheck desktop client (Windows): an Electron shell around the web frontend.
 *
 * The frontend build is bundled into the application and served from the
 * custom origin app://buildcheck/ with a single-page-app fallback, so the very
 * same code and routes (including /b/{token}) work as on the web. All data
 * comes from the same REST API; its address is configurable by the user.
 */
import { app, BrowserWindow, ipcMain, type IpcMainInvokeEvent, Menu, net, protocol, screen, shell } from "electron";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { resolveRendererFile } from "./renderer-path";
import {
  DEFAULT_API_URL,
  isLocalHost,
  isPositionVisible,
  loadSettings,
  MIN_HEIGHT,
  MIN_WIDTH,
  normalizeApiUrl,
  saveSettings,
  Settings,
} from "./settings";
import { settingsPageHtml } from "./settings-page";

const SCHEME = "app";
const HOST = "buildcheck";
const ORIGIN = `${SCHEME}://${HOST}`;
const SETTINGS_PATH = "/__settings";

const settingsFile = (): string => join(app.getPath("userData"), "settings.json");
const defaultApiUrl = (): string => process.env.BUILDCHECK_DEFAULT_API_URL || DEFAULT_API_URL;
const rendererRoot = (): string => join(app.getAppPath(), "renderer");
const preloadPath = (): string => join(__dirname, "preload.js");
/** Window/taskbar icon; also used when running unpackaged (`npm start`), where the exe is electron.exe. */
const windowIcon = (): string | undefined => {
  const file = join(app.getAppPath(), "build", "icon.png");
  return existsSync(file) ? file : undefined;
};

let settings: Settings;
let mainWindow: BrowserWindow | null = null;
let settingsWindow: BrowserWindow | null = null;

// Must happen before the app is ready: makes app:// a normal secure origin
// (relative URLs, localStorage, fetch and CORS behave like on https://).
protocol.registerSchemesAsPrivileged([
  { scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } },
]);

function contentSecurityPolicy(): string {
  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self' data:",
    `connect-src 'self' ${settings.apiBaseUrl}`,
    "object-src 'none'",
    "base-uri 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}

function registerAppProtocol(): void {
  protocol.handle(SCHEME, async (request) => {
    const url = new URL(request.url);
    if (url.host !== HOST) {
      return new Response("Not found", { status: 404 });
    }
    if (url.pathname === SETTINGS_PATH) {
      return new Response(settingsPageHtml(), { headers: { "Content-Type": "text/html; charset=utf-8" } });
    }
    const file = resolveRendererFile(rendererRoot(), url.pathname);
    if (!file) {
      return new Response("Not found", { status: 404 });
    }
    const response = await net.fetch(pathToFileURL(file).toString());
    const headers = new Headers(response.headers);
    if (file.endsWith("index.html")) {
      headers.set("Content-Security-Policy", contentSecurityPolicy());
      headers.set("Cache-Control", "no-cache");
    }
    return new Response(response.body, { status: response.status, headers });
  });
}

function isAppUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === `${SCHEME}:` && parsed.host === HOST;
  } catch {
    return false;
  }
}

/** Store pages and other external links open in the system browser, never inside the app. */
function hardenNavigation(window: BrowserWindow): void {
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) {
      void shell.openExternal(url);
    }
    return { action: "deny" };
  });
  window.webContents.on("will-navigate", (event, url) => {
    if (!isAppUrl(url)) {
      event.preventDefault();
      if (/^https?:\/\//i.test(url)) {
        void shell.openExternal(url);
      }
    }
  });
}

function persistWindowBounds(): void {
  if (!mainWindow || mainWindow.isDestroyed()) {
    return;
  }
  const maximized = mainWindow.isMaximized();
  const bounds = maximized ? mainWindow.getNormalBounds() : mainWindow.getBounds();
  settings.window = { ...bounds, maximized };
  saveSettings(settingsFile(), settings);
}

function createMainWindow(): void {
  const bounds = settings.window;
  // A position saved on a monitor that is no longer connected would open the
  // window off-screen; in that case let the system place it.
  const visible =
    bounds.x !== undefined &&
    bounds.y !== undefined &&
    isPositionVisible(
      { x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height },
      screen.getAllDisplays().map((d) => d.workArea),
    );
  mainWindow = new BrowserWindow({
    width: bounds.width,
    height: bounds.height,
    x: visible ? bounds.x : undefined,
    y: visible ? bounds.y : undefined,
    minWidth: MIN_WIDTH,
    minHeight: MIN_HEIGHT,
    title: "BuildCheck",
    icon: windowIcon(),
    show: false,
    backgroundColor: "#f4f5f7",
    webPreferences: {
      preload: preloadPath(),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false, // the preload uses ipcRenderer.sendSync; the page itself stays isolated
      webSecurity: true,
    },
  });
  if (bounds.maximized) {
    mainWindow.maximize();
  }
  hardenNavigation(mainWindow);
  mainWindow.once("ready-to-show", () => mainWindow?.show());
  mainWindow.on("close", persistWindowBounds);
  mainWindow.on("closed", () => {
    mainWindow = null;
  });

  if (!existsSync(join(rendererRoot(), "index.html"))) {
    void mainWindow.loadURL(
      "data:text/html;charset=utf-8," +
        encodeURIComponent(
          "<body style='font:15px Segoe UI,sans-serif;padding:32px'><h2>Интерфейс не найден</h2>" +
            "<p>В сборку не попали файлы фронтенда. Выполните <code>npm run build</code> " +
            "(см. README) и запустите приложение снова.</p></body>",
        ),
    );
    return;
  }
  void mainWindow.loadURL(`${ORIGIN}/`);
}

function openSettingsWindow(): void {
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    settingsWindow.focus();
    return;
  }
  settingsWindow = new BrowserWindow({
    width: 520,
    height: 360,
    resizable: false,
    minimizable: false,
    maximizable: false,
    parent: mainWindow ?? undefined,
    modal: Boolean(mainWindow),
    title: "Настройки подключения",
    icon: windowIcon(),
    show: false,
    autoHideMenuBar: true,
    webPreferences: { preload: preloadPath(), contextIsolation: true, nodeIntegration: false, sandbox: false },
  });
  settingsWindow.setMenu(null);
  hardenNavigation(settingsWindow);
  settingsWindow.once("ready-to-show", () => settingsWindow?.show());
  settingsWindow.on("closed", () => {
    settingsWindow = null;
  });
  void settingsWindow.loadURL(`${ORIGIN}${SETTINGS_PATH}`);
}

async function testConnection(input: string): Promise<{ ok: boolean; message: string }> {
  let origin: string;
  try {
    origin = normalizeApiUrl(input);
  } catch (error) {
    return { ok: false, message: (error as Error).message };
  }
  try {
    const response = await net.fetch(`${origin}/api/health`, { signal: AbortSignal.timeout(8000) });
    if (!response.ok) {
      return { ok: false, message: `Сервер ответил ошибкой ${response.status}` };
    }
    const body = (await response.json()) as { status?: string };
    return body.status === "ok"
      ? { ok: true, message: "Связь с сервером есть" }
      : { ok: false, message: "По этому адресу отвечает не сервер BuildCheck" };
  } catch {
    return { ok: false, message: "Не удалось связаться с сервером. Проверьте адрес и подключение к сети" };
  }
}

function registerIpc(): void {
  ipcMain.on("settings:api-base-url", (event) => {
    event.returnValue = settings.apiBaseUrl;
  });
  ipcMain.on("settings:open", openSettingsWindow);
  ipcMain.on("settings:close", () => settingsWindow?.close());
  // Defence in depth: the settings API is exposed by the preload only on the
  // settings page, and the main process double-checks who is calling.
  const fromSettingsPage = (event: IpcMainInvokeEvent): boolean =>
    event.senderFrame?.url === `${ORIGIN}${SETTINGS_PATH}`;
  const denied = { ok: false, message: "Действие недоступно из этого окна" };

  ipcMain.handle("settings:get", () => ({ apiBaseUrl: settings.apiBaseUrl }));
  ipcMain.handle("settings:test", (event, url: string) =>
    fromSettingsPage(event) ? testConnection(String(url ?? "")) : denied,
  );
  ipcMain.handle("settings:save", (event, url: string) => {
    if (!fromSettingsPage(event)) {
      return denied;
    }
    try {
      settings.apiBaseUrl = normalizeApiUrl(String(url ?? ""));
    } catch (error) {
      return { ok: false, message: (error as Error).message };
    }
    saveSettings(settingsFile(), settings);
    settingsWindow?.close();
    mainWindow?.webContents.reload(); // the preload re-reads the address
    return { ok: true, message: "Сохранено" };
  });
}

function buildMenu(): void {
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        label: "Файл",
        submenu: [
          { label: "Настройки подключения…", accelerator: "Ctrl+,", click: openSettingsWindow },
          { type: "separator" },
          { label: "Выход", role: "quit" },
        ],
      },
      {
        label: "Правка",
        submenu: [
          { label: "Отменить", role: "undo" },
          { label: "Повторить", role: "redo" },
          { type: "separator" },
          { label: "Вырезать", role: "cut" },
          { label: "Копировать", role: "copy" },
          { label: "Вставить", role: "paste" },
          { label: "Выделить всё", role: "selectAll" },
        ],
      },
      {
        label: "Вид",
        submenu: [
          { label: "Обновить", role: "reload" },
          { type: "separator" },
          { label: "Увеличить", role: "zoomIn" },
          { label: "Уменьшить", role: "zoomOut" },
          { label: "Обычный размер", role: "resetZoom" },
          { type: "separator" },
          { label: "Во весь экран", role: "togglefullscreen" },
        ],
      },
    ]),
  );
}

// The development server uses a self-signed certificate. It is accepted only
// for a server on this very computer and only when it is the configured API.
app.on("certificate-error", (event, _webContents, url, _error, _certificate, callback) => {
  try {
    const target = new URL(url);
    const api = new URL(settings.apiBaseUrl);
    if (isLocalHost(target.hostname) && target.host === api.host) {
      event.preventDefault();
      callback(true);
      return;
    }
  } catch {
    // fall through to rejection
  }
  callback(false);
});

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) {
        mainWindow.restore();
      }
      mainWindow.focus();
    }
  });

  void app.whenReady().then(() => {
    settings = loadSettings(settingsFile(), defaultApiUrl());
    registerAppProtocol();
    registerIpc();
    buildMenu();
    createMainWindow();
    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createMainWindow();
      }
    });
  });

  app.on("window-all-closed", () => app.quit());
}
