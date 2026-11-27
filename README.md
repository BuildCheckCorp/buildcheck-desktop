# buildcheck-desktop

Windows 10/11 desktop client of **BuildCheck**: an Electron shell around the web frontend
built in `../buildcheck-frontend`. It shows the same UI and talks to the same REST API as
the web version, so one account works in both.

## How it works

- `scripts/copy-frontend.mjs` copies the built frontend (`FRONTEND_DIST`, default
  `../buildcheck-frontend/dist`) into `renderer/`, which is packaged into the application.
- `src/main.ts` serves `renderer/` from the custom origin `app://buildcheck/` with a
  single-page-app fallback, so routes such as `/b/{token}` work exactly as on the web.
- `src/preload.ts` exposes `window.buildcheckDesktop = { isDesktop, apiBaseUrl, openSettings() }`.
  The frontend sends API requests to `apiBaseUrl` when this object is present.
- The API address is changed in **Файл → Настройки подключения…** (`Ctrl+,`) or from the
  user menu of the UI. It is stored in `%APPDATA%\BuildCheck\settings.json` together with
  the window size. Default: `https://localhost` (override at build/start time with
  `BUILDCHECK_DEFAULT_API_URL`).
- Links to stores open in the system browser. Node integration is off, context isolation
  is on, the page gets a strict Content-Security-Policy.
- A self-signed certificate is accepted **only** for a server on `localhost` that is the
  configured API (development stack). Any other server needs a valid certificate; plain
  `http://` is allowed for localhost only.

The server must list `app://buildcheck` in `CORS_ORIGINS` (it is there by default).

## Requirements

Node.js 20+ and npm on Windows. Nothing is installed globally.

## Run in development

```powershell
cd ..\buildcheck-frontend; npm ci; npm run build
cd ..\buildcheck-desktop;  npm ci; npm start
```

The backend must be running (see `buildcheck-infra`).

## Tests

```powershell
npm test
```

Unit tests (Node test runner) cover request-path resolution (SPA fallback, path traversal)
and settings validation/persistence.

## Build the installer

```powershell
cd ..\buildcheck-frontend; npm ci; npm run build
cd ..\buildcheck-desktop;  npm ci; npm run dist
```

Result: `release\BuildCheck-Setup-<version>.exe` (NSIS, x64, per-user install, Russian
installer UI, desktop and Start-menu shortcuts). `npm run dist:dir` produces an unpacked
application in `release\win-unpacked\` without an installer.

To take the frontend from another place:

```powershell
$env:FRONTEND_DIST = "D:\somewhere\dist"; npm run dist
```

The installer is not code-signed, so Windows SmartScreen shows a warning on first launch.
To sign it, set the standard electron-builder variables `CSC_LINK` and `CSC_KEY_PASSWORD`
and remove `"signAndEditExecutable": false` from the `build.win` section of `package.json`.

That option is set on purpose: with it electron-builder does not download its `winCodeSign`
tool bundle, whose archive contains symbolic links and cannot be unpacked on Windows by a
user without the "create symbolic links" privilege (the build fails with
`Cannot create symbolic link`). The icon and the version resource of `BuildCheck.exe`
(product name, description, version) are written instead by the `afterPack` hook
`scripts/after-pack.cjs` with the pure-JavaScript library `resedit` — no external tools and
no special privileges. The installer gets the same icon from NSIS.

### Icon

`build/icon.svg` is the source (the logo of the web header on the brand blue). `build/icon.ico`
(16–256 px) and `build/icon.png` (512 px, window icon when running unpackaged) are generated
from it and committed. After changing the SVG, regenerate them with any SVG rasteriser, for
example `sharp` + `png-to-ico` in a throwaway Node container.

### Building on Linux/macOS

Not a supported target for the application itself (Windows only), but the Windows
installer can be cross-built in a container:

```bash
docker run --rm -v "$PWD/..":/project -w /project/buildcheck-desktop \
  electronuserland/builder:wine sh -c "npm ci && npm run dist"
```

## Environment variables

See `.env.example`. They are read from the process environment (no `.env` loader).

| Variable | Used by | Meaning |
| --- | --- | --- |
| `FRONTEND_DIST` | build script | folder with the built frontend |
| `BUILDCHECK_DEFAULT_API_URL` | application start | API address used until the user changes it |
