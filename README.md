# buildcheck-desktop

Windows 10/11 desktop client of **BuildCheck**: an Electron shell around the web frontend
built in `../buildcheck-frontend`. It shows the same UI and talks to the same REST API as
the web version, so one account works in both.

## Install

1. Download `BuildCheck-Setup-<version>.exe` (Windows 10/11, x64 only) from the GitHub
   Releases page of this repository, or from the `BuildCheck-Setup` artifact of a CI run.
2. The installer is not code-signed, so Windows SmartScreen says "Windows protected your
   PC": click **More info → Run anyway**.
3. The installer (Russian UI) asks who to install for. The default, **only for me**, needs no
   administrator rights and installs into `%LOCALAPPDATA%\Programs\BuildCheck`; **for all
   users** asks for elevation and installs into `Program Files\BuildCheck`. The next page lets
   you choose another folder. Desktop and Start-menu shortcuts named `BuildCheck` are created.
4. On first launch the application connects to `https://localhost`. Set the real server
   address in **Файл → Настройки подключения…** (`Ctrl+,`); the window reloads with the new
   address after saving.

Uninstall from **Settings → Apps → Installed apps → BuildCheck** (or Control Panel →
Programs and Features), or run `Uninstall BuildCheck.exe` from the installation folder.
User data in `%APPDATA%\BuildCheck` (connection settings, window size, browser storage) is
**kept**; delete that folder by hand for a clean removal. Installing a newer version over
the old one keeps the settings too.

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

The command compiles `src/` with `tsc` and runs the unit tests (Node test runner) from
`src/lib.test.ts`: request-path resolution (SPA fallback, missing assets, path traversal),
API address validation and local-host detection, ignoring a window position saved on a
disconnected monitor, settings save/load and recovery from a damaged file. CI runs the same
command on Windows for every push to `main` and every version tag.

## Build the installer

```powershell
cd ..\buildcheck-frontend; npm ci; npm run build
cd ..\buildcheck-desktop;  npm ci; npm run dist
```

Result: `release\BuildCheck-Setup-<version>.exe` (NSIS assisted installer, x64, Russian
UI, per-user install by default with an optional all-users mode, changeable folder, desktop
and Start-menu shortcuts; see the `build.nsis` section of `package.json`). The version is
taken from `version` in `package.json`. `npm run dist:dir` produces an unpacked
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

### Release (CI)

`.github/workflows/ci.yml` has two jobs on `windows-latest`:

- `test` — `npm ci` and `npm test` on every push to `main` and every `v*` tag;
- `installer` — after `test`, on a `v*` tag or a manual run (**Actions → CI → Run
  workflow**): checks out this repository and `AtikD/buildcheck-frontend`, builds the
  frontend, runs `npm run dist` and attaches `release\*.exe` to the run as the
  `BuildCheck-Setup` artifact.

On a tag the installer is also published to **GitHub Releases**: the release for the tag is
created (title `BuildCheck <tag>`, notes generated by GitHub) or, if it already exists, its
`.exe` asset is replaced. This uses the built-in `GITHUB_TOKEN` with job-level
`permissions: contents: write`; manual runs publish only the artifact.

The frontend repository is private, so the repository needs the secret
`FRONTEND_REPO_TOKEN`: a fine-grained personal access token with read-only **Contents**
access to `buildcheck-frontend`.

To release a version:

```powershell
# bump "version" in package.json first, commit it
git tag v0.1.0
git push origin v0.1.0
```

Keep the tag equal to `version` in `package.json`: the file name comes from `version`,
the release name from the tag.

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
