# ZOVIVE Wildlife Monitoring System

React + Vite dashboard, Spring Boot 3.3.5 REST API, and MySQL. The sample system has wildlife records, but no live camera ingestion or AI detection service.

## Contents

- [Project status](#project-status) · [Folder structure](#folder-structure) · [Frontend: set up, build and test](#frontend-set-up-build-and-test)
- [Ranger character and animation assets](#ranger-character-and-animation-assets) · [Remaining integration work](#remaining-integration-work)
- [Authentication](#authentication) · [Station desktop app](#station-desktop-app)

## Project status

As of 26 December 2026, on the branch `feature/frontend-ui-ux`:

- The frontend design is approved: 23 pages, a blue-teal day theme and the low-light "Quiet Teal" night theme, the forest-glass sign-in page and the ranger animation.
- Station, camera, fence, alert and detection screens still show **sample data**, marked "Mock data". Accounts, settings and the audit log use the real backend.
- The branch is not merged into `main` and not deployed.

## Folder structure

| Folder | Contents |
|---|---|
| `frontend/src/pages/` | One file per page |
| `frontend/src/components/` | Sign-in page, ranger intro and shared parts; `station/` holds the parts of every page after sign-in |
| `frontend/src/components/station/station.css` | The design system. All colours of both themes are at the top |
| `frontend/src/services/stations/` | Where station data comes from: `apiSource.js` (real service) and `mock/` (sample data only) |
| `frontend/src/auth/`, `settings/`, `hooks/` | Roles and access, company settings, shared logic |
| `frontend/public/models/` | Ranger 3D models |
| `frontend/public/images/` | Pictures: sign-in forest, `dashboard/`, `wildlife/` |
| `frontend/public/videos/` | Tiger video |
| `frontend/src-tauri/` | Station desktop app |
| `backend/`, `database/` | Spring Boot API and database description |
| `docs/` | Integration notes and the clean-up report |

## Frontend: set up, build and test

Node.js 20 or newer. In `frontend/`:

```bash
npm install
npm run dev              # website on http://localhost:5173
npm run dev:station      # station app pages on http://localhost:5174
npm run build            # production build of the website, in dist/
npm run build:station    # production build of the station app pages
npm run preview          # look at the production build
```

There is no automatic frontend test command in this repository yet. Before a push, run both builds and check the sign-in page and all pages in the day and night theme, on a phone width and on a desktop width. The backend tests run with `mvn test` in `backend/`.

[`frontend/DATA_SOURCE.md`](frontend/DATA_SOURCE.md) explains how to switch from sample data to the real station service.

## Ranger character and animation assets

Do not delete or rename these files. The sign-in page loads them by name.

| File | Use |
|---|---|
| `frontend/public/models/zovive-ranger-phase7.glb` | Approved ranger, with skeleton, shape keys and animations |
| `frontend/public/models/zovive-ranger-phase7.pack` | The same ranger, packed so that the page opens faster |
| `frontend/public/models/zovive-ranger-light.bin` | Prepared light for the ranger |
| `frontend/public/models/zovive-ranger-phase6.glb` | Reserve, used if the main model cannot be loaded |
| `frontend/public/models/zovive-ranger.glb` | First ranger, kept for recovery |
| `frontend/public/images/login-forest-clear-*.webp`, `login-root-c2.webp` | Forest and hanging root of the intro |
| `frontend/public/images/forest-ranger-character-reference.png` | Character reference |
| `frontend/public/videos/tiger-forest-prototype.mp4` | Tiger video, used by the sample cameras. Keep it when the sample data goes |

The animation code is `LoginCanopyScene.jsx`, `forestIntro.js`, `introLayout.js` and `livingRoot.js` in `frontend/src/components/`.

The Blender source files are too large for GitHub. The project owner keeps them locally: the approved Blender file, earlier approved versions, textures and references, with checksums, are in the folder `ZOVIVE/character/` of the project workspace.

## Remaining integration work

Frontend design is done in this branch. Backend, database, API, sign-in rules and permissions belong to Ani-000. The open points are in [`docs/INTEGRATION.md`](docs/INTEGRATION.md).

## Authentication

- Spring Security authenticates usernames or email addresses with BCrypt (work factor 12).
- The API issues signed JWT access tokens in `HttpOnly` cookies. The frontend never stores the access token in local or session storage. With `AUTH_COOKIE_SECURE=true` (HTTPS, required in production because the frontend and API are on different sites) the auth and CSRF cookies are `Secure; SameSite=None`; local HTTP development (`AUTH_COOKIE_SECURE=false`) keeps `SameSite=Strict`.
- Mutating API requests require a CSRF token obtained from `GET /api/auth/csrf` and sent as `X-XSRF-TOKEN`.
- Access tokens last 2 hours by default or 7 days when “Remember this device” is selected. Logout revokes the active token in the database.
- There are four roles. `SUPER_ADMIN` manages Executive Admin accounts only and sees no forest data. `EXECUTIVE_ADMIN` works in every forest and changes the company settings. `FOREST_ADMIN` works in its own forests and manages their Rangers. `RANGER` views its own forests, plus any extra permission it was granted.
- There is no public registration route. Create the first administrator with the environment variables below.

### Initial administrator and local configuration (PowerShell)

For direct MySQL setup, start MySQL and create/allow the `wildlife` database user. The guided local script below can also use a development-only H2 database when MySQL is unavailable.

For guided startup on Windows, open PowerShell in `backend` and run `.\start-local.ps1`. When MySQL is listening on port 3306, the script uses MySQL. If it is unavailable, it starts a persistent H2 database under `backend/data` for local development; the default and production configuration remains MySQL. The script generates a local JWT key and privately prompts for the first admin username, email, and password (and MySQL credentials when MySQL is used). The bootstrap values create the first admin only when the database has no admin yet; they do not reset an existing account.

```powershell
cd "D:\exp 10\wildlife-monitoring-system\wms\backend"
$random = [Security.Cryptography.RandomNumberGenerator]::Create()
$keyBytes = New-Object byte[] 32
$random.GetBytes($keyBytes)
$env:JWT_SECRET = [Convert]::ToBase64String($keyBytes)
$env:AUTH_COOKIE_SECURE = "false" # Local HTTP only. Set true behind HTTPS.
$env:CORS_ORIGINS = "http://localhost:5173"
$env:DB_HOST = "localhost"
$env:DB_PORT = "3306"
$env:DB_NAME = "wildlife"
$env:DB_USERNAME = "root"
$secureDbPassword = Read-Host "MySQL password" -AsSecureString
$dbPtr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureDbPassword)
$env:DB_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($dbPtr)
[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($dbPtr)
$env:INITIAL_ADMIN_USERNAME = "zovive-admin"
$env:INITIAL_ADMIN_EMAIL = "admin@example.com"
$secureAdminPassword = Read-Host "New administrator password (16–72 UTF-8 bytes)" -AsSecureString
$adminPtr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureAdminPassword)
$env:INITIAL_ADMIN_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($adminPtr)
[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($adminPtr)
mvn spring-boot:run
```

The first startup creates this Executive Admin only if no Executive Admin exists. To also create the first Super Admin (who manages only Executive Admin accounts), set `INITIAL_SUPER_ADMIN_USERNAME`, `INITIAL_SUPER_ADMIN_EMAIL` and `INITIAL_SUPER_ADMIN_PASSWORD` the same way; it is created only if no Super Admin exists. Older `ADMIN` and `FOREST_OFFICER` accounts become `EXECUTIVE_ADMIN` and `RANGER` on the first start of this version. The password is BCrypt-hashed before it is saved. Remove `INITIAL_ADMIN_PASSWORD` from the shell after bootstrap. Do not place production passwords or `JWT_SECRET` in source files, frontend `VITE_*` variables, or Git. For production, supply secrets through the hosting provider, set `AUTH_COOKIE_SECURE=true`, set `CORS_ORIGINS` to the exact HTTPS frontend origin, and use HTTPS.

There is intentionally no public sign-up page. Accounts are created on the **Users** page, following SRS section 2.2: the Super Admin creates Executive Admins, an Executive Admin creates Forest Admins and Rangers in any forest, and a Forest Admin creates Rangers in its own forests. Company-wide settings (time zone, formats, alert preferences, retention, session timeout and sign-in lockout) are on **Settings**, for the Executive Admin only. The admin chooses an initial password of at least 16 characters and shares it with that operator using a secure channel. The operator then signs in with their username or email. If the backend reports “not responding,” start MySQL first, then start Spring Boot in its own terminal; Vite does not start the API automatically.

The datasource password has no source-code default. `database/schema.sql` documents the tables; JPA creates/updates them with `spring.jpa.hibernate.ddl-auto=update`.

### Start the frontend

In a second terminal:

```powershell
cd "D:\exp 10\wildlife-monitoring-system\wms\frontend"
npm install
npm run dev
```

Open `http://localhost:5173`. `frontend/.env.development` holds the development settings (public, no secrets); `frontend/.env.production` is used only for production builds and stays private; `VITE_API_URL` defaults to `http://localhost:8080`.

## Station desktop app

The station app is a desktop build of the same frontend, wrapped with [Tauri v2](https://v2.tauri.app). All four roles can sign in. Executive Admins also get Forests, Users and the Audit Log; a Super Admin gets Users and the Audit Log. Company-wide settings, and Users and the Audit Log for Forest Admins, stay on the website.

### Requirements

- Node.js and `npm install` in `frontend/`
- Rust (stable), installed with [rustup](https://rustup.rs)
- System libraries for Tauri: see [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) (on Linux: webkit2gtk 4.1, libappindicator/ayatana, librsvg; on Windows: WebView2 and the Visual Studio C++ build tools; on macOS: Xcode command line tools)

### Run during development

```bash
cd frontend
npm run dev:station   # station web build on http://localhost:5174
npm run app:dev       # opens the desktop window
```

Add `--kiosk` or set `ZOVIVE_KIOSK=1` to start full screen.

### Build the installers

```bash
cd frontend
npm run app:build
```

The installers appear in `frontend/src-tauri/target/release/bundle/`. Each system must be built on that system (or in CI):

| System | Installer | Install with |
|---|---|---|
| Fedora / RHEL | `rpm/ZOVIVE Station-<version>-1.x86_64.rpm` | `sudo dnf install "./ZOVIVE Station-<version>-1.x86_64.rpm"` |
| Ubuntu / Debian | `deb/ZOVIVE Station_<version>_amd64.deb` | `sudo apt install "./ZOVIVE Station_<version>_amd64.deb"` |
| Any Linux | `appimage/ZOVIVE Station_<version>_amd64.AppImage` | `chmod +x` the file, then run it |
| Windows | `msi/…msi` or `nsis/…-setup.exe` | Double-click the installer |
| macOS | `dmg/…dmg` | Open it and drag the app to Applications |

The production build reads its server address from `frontend/.env.production`, which stays private. Installers for Windows and macOS should be code-signed before they are shared, or the system will warn users. Uninstall with `sudo dnf remove zovive-station`, `sudo apt remove zovive-station`, or the system's normal app removal.

### Automatic updates

Installed applications update themselves from GitHub Releases, using Tauri's updater. When the application starts, and when Settings is opened, it checks `latest.json` in the newest published release. What happens next depends on the size of the update:

- **Small updates** (only the last number grows, e.g. `0.2.0` → `0.2.1`) install by themselves in the background. The AppImage and macOS use the new version from the next start, and a notice offers **Restart now**. The Windows setup (`.exe`) installs it when the window is closed.
- **Larger updates** (`0.2.x` → `0.3.0` or `1.0.0`) are offered with **Install and restart**, so nobody is surprised by a bigger change.
- **System packages** (`.deb`, `.rpm`, `.msi`) always ask for the computer's administrator password, so every update is offered instead of installed silently. For silent small updates, install the AppImage on Linux and the setup `.exe` on Windows.

The application never restarts on its own, so a base station screen is not interrupted mid-shift. Use a patch number for fixes and small changes, and raise the middle number for new features. An update is installed only if its signature matches the public key in `frontend/src-tauri/tauri.conf.json`, so nobody can push a fake update.

**One-time setup (repository admin):**

1. Keep the updater private key safe and out of Git. Whoever generated it holds it; if it is lost, installed applications can no longer be updated and must be reinstalled by hand. A new key pair is made with `npx tauri signer generate -w ~/.tauri/zovive-station.key`; its public key then goes in `plugins.updater.pubkey`.
2. In GitHub → Settings → Secrets and variables → Actions, add the secrets `TAURI_SIGNING_PRIVATE_KEY` (the contents of the private key file) and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` (empty if none), and the variables listed at the top of `.github/workflows/station-release.yml` (the production `VITE_*` settings).

**Releasing an update:**

1. Raise `version` in `frontend/src-tauri/tauri.conf.json` (e.g. `0.1.0` → `0.2.0`) and commit it.
2. Push a matching tag: `git tag station-v0.2.0 && git push origin station-v0.2.0`.
3. The **Station app release** workflow builds Linux, Windows and macOS installers, signs them and creates a **draft** release.
4. Check the draft, then press **Publish**. Installed applications pick the update up at their next start.

Updates work for the AppImage, `.deb`, `.rpm`, Windows and macOS installers. Builds made locally with `npm run app:build` also check for updates, but they are not signed for updating. The download address for the website later is `https://github.com/Aswin-0304/wildlife-monitoring-system/releases/latest`.

## Authentication endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/auth/csrf` | Return a CSRF token and set its cookie |
| POST | `/api/auth/login` | Validate credentials and issue the HttpOnly JWT cookie |
| GET | `/api/auth/me` | Return the authenticated user's public profile |
| POST | `/api/auth/logout` | Revoke the current token and clear the cookie |
| POST | `/api/auth/password-reset` | Ask the person's administrator for a new password; the answer is the same for any name |
| GET/POST/PATCH/DELETE | `/api/users[/{id}]` | Accounts the caller's role may manage; password hashes are never returned |
| PUT | `/api/users/me/password` | Change your own password |

Login body: `{"identifier":"username-or-email","password":"…","rememberMe":false}`. Login and logout POSTs require the CSRF cookie and matching `X-XSRF-TOKEN` header.

## Existing wildlife API

All `/api/**` endpoints except CSRF, login, logout and password-reset need a signed-in account. Executive Admins read and change every record, Forest Admins those of their own forests, and Rangers only read those of their own forests. Records without a forest (made before records had one) are shown to the Executive Admin only. Every change is written to the Audit Log.

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/detections?species=&from=YYYY-MM-DD&to=YYYY-MM-DD` | List/search/filter detections |
| POST | `/api/detections` | Add a detection |
| PUT/DELETE | `/api/detections/{id}` | Change or delete a detection (Executive Admin only; the species first reported is kept) |
| GET/POST/PUT/DELETE | `/api/cameras[/{id}]` | Manage cameras |
| GET/POST | `/api/alerts` | List/create alerts |
| PUT | `/api/alerts/{id}` | Update alert status |
| GET | `/api/dashboard/stats` | Dashboard summary |
| GET/POST/PATCH/PUT | `/api/fleet/**` | Forests, station moves, device lifecycle and detection reviews |
| GET/PUT | `/api/settings`, `/api/settings/workspace` | Company settings (Executive Admin), and the part every screen needs |
| POST/PUT/DELETE | `/api/live-views[/{id}]` | Open, keep and end a live video view; the server records it in the Audit Log |
| GET | `/api/audit` | Audit Log, limited to what the role may see |

### Errors

A failed request is answered with `{"message": "..."}` in plain words. An unexpected error (500) also has a `reference`; search the server log for it to find the cause.

The screens are `frontend/src/components/ErrorScreen.jsx` (server unreachable, unavailable, offline, crashed and so on), `frontend/src/pages/NotAvailable.jsx` (404 and no access) and `ErrorState` in `components/station/parts.jsx` (one list failed). `frontend/public/maintenance.html` needs no other file: set the hosting service to show it during planned work. Do not add a `404.html`: Cloudflare Pages would then stop opening the application for direct links.

## Verification

Run backend integration tests (uses an isolated in-memory H2 database; it does not need or change your MySQL data):

```powershell
cd "D:\exp 10\wildlife-monitoring-system\wms\backend"
mvn test
```

The integration suite verifies valid and invalid login, cookie attributes and token non-disclosure, protected APIs, logout revocation, role and forest permissions, settings, the Audit Log, fleet changes, and detection, camera, and alert CRUD. Build the frontend with:

```powershell
cd "D:\exp 10\wildlife-monitoring-system\wms\frontend"
npm run build
```

No password-reset email is sent. **Forgot password** on the sign-in page sends the request to the person's administrator, who sees it on the Users page and sets a new password. Operational login rate limiting should also be enforced at the reverse proxy or API gateway before public production exposure.

## Base-station dashboard data

The dashboard shows sample data until a data provider is connected. [frontend/DATA_SOURCE.md](frontend/DATA_SOURCE.md) explains how to switch to real data.
