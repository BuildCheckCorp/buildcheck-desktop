/**
 * Preload script: the only bridge between the web UI and the desktop shell.
 *
 * The frontend (the same build that nginx serves on the web) checks
 * `window.buildcheckDesktop` at start-up: when present it sends API requests to
 * `apiBaseUrl` instead of its own origin and shows a "connection settings" item.
 */
import { contextBridge, ipcRenderer } from "electron";

const isSettingsWindow = window.location.pathname === "/__settings";

if (isSettingsWindow) {
  contextBridge.exposeInMainWorld("buildcheckSettings", {
    get: (): Promise<{ apiBaseUrl: string }> => ipcRenderer.invoke("settings:get"),
    test: (url: string): Promise<{ ok: boolean; message: string }> => ipcRenderer.invoke("settings:test", url),
    save: (url: string): Promise<{ ok: boolean; message: string }> => ipcRenderer.invoke("settings:save", url),
    close: (): void => ipcRenderer.send("settings:close"),
  });
} else {
  contextBridge.exposeInMainWorld("buildcheckDesktop", {
    isDesktop: true,
    // Read synchronously so the value is available before the frontend bundle runs.
    apiBaseUrl: ipcRenderer.sendSync("settings:api-base-url") as string,
    openSettings: (): void => ipcRenderer.send("settings:open"),
  });
}
