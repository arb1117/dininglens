> This is the only active DiningLens codebase: `C:\Users\arb11\Projects\DiningLens-Workspace\App`. Historical copies are under `../History`. Start with `../START-HERE.txt`.

# DiningLens programmer setup

This is the consolidated December 1, 2026 source snapshot. It starts from Claude's `chore/post-merge-hardening` commit `28628048a036eb675c2f8f4ade1b55dba37c55aa`, which already contains PRs 1 through 5, and adds the fixes described in `../Docs/CHANGES.md`. Use this folder for review and future development. The other copies are historical references.

The app combines photo estimates, nutrition-label reading, barcodes, food search, local meal history, goals, saved foods/meals, weight, water, exercise, coach chat, and limited venue/menu context. It is an Expo SDK 54 React Native app with an Express backend. Navigation uses React Navigation, not Expo Router. No account, cloud sync, real billing, or active HealthKit integration is included.

## Run locally

Use Node 24 LTS and npm; validation used Node 24.16.0. Open a terminal in this folder:

```powershell
npm ci
if (!(Test-Path .env)) { Copy-Item .env.example .env }
```

On macOS/Linux, use `cp .env.example .env`. Edit the new `.env` locally:

- `EXPO_PUBLIC_PROXY_URL=http://YOUR_COMPUTER_LAN_IP:3001` for a physical phone on the same network. A phone's `localhost` points to the phone. Android emulator normally uses `http://10.0.2.2:3001`.
- `NODE_ENV=development` for local work; keep `BETA_OPEN_ACCESS=true` for the free beta.
- Set `ANTHROPIC_API_KEY` for photo/label/coach AI, `USDA_API_KEY` for food search capacity, Nearby restaurants come from OpenStreetMap and need no key. Open Food Facts needs no key either. Missing keys limit those features.
- Backend keys must never have an `EXPO_PUBLIC_` prefix. They must not be committed, pasted into review notes, or included in the app bundle.

In terminal 1:

```powershell
npm run server
```

In terminal 2, from this same folder:

```powershell
npm start
```

Open an SDK 54 compatible client/simulator. A current app-store Expo Go may not support SDK 54; use an appropriate development build instead of changing SDK versions just to match Expo Go. The existing EAS `development` profile sets `developmentClient=true`, but `expo-dev-client` is not installed. Install the SDK-compatible version deliberately before using that profile. Preview builds are a separate path.

## Verify changes

```powershell
npm run check
npm run lint
npm test -- --runInBand
npm run smoke:backend -- http://localhost:3001
npm audit --prefix server --omit=dev
npx expo export --platform all --output-dir dist
```

The smoke script checks health plus missing-identity rejection and does not make paid AI calls. December 1 validation: tests, typecheck, lint and exports pass (run `npm test` for the current count); typecheck and lint passed; Android and iOS JavaScript/Hermes exports succeeded; isolated backend smoke passed 7/7. These checks do not establish real-device behavior, external provider uptime, or photo accuracy.

## Deploy the backend

`server/package.json` and `server/package-lock.json` define the backend-only runtime. From this folder:

```powershell
npm ci --prefix server --omit=dev
npm run server
```

The Render blueprint uses those commands and Node 24. Its `starter` plan is paid. Set backend secrets on the host and confirm `/health` returns HTTP 200 with `status: ok`. The configured URL `https://dininglens-api.onrender.com` returned HTTP 404 with `x-render-routing: no-server` during this review. The supplied configuration is not a deployed server.

The Dockerfile installs only backend dependencies. No container build was performed in this review. No secrets are included in this handoff.

## Build an installable app

After a working HTTPS backend exists, update `EXPO_PUBLIC_PROXY_URL` in **all relevant `eas.json` profiles**. Those profile values override local assumptions. Link the correct Expo/EAS project and confirm package/bundle identifiers and signing credentials. Neither Expo owner nor EAS project ID is set in `app.json`.

```powershell
npx eas-cli login
npx eas-cli build --profile preview --platform android
npx eas-cli build --profile preview --platform ios
```

Android preview is configured as an APK. iOS internal distribution requires Apple's provisioning/device setup; TestFlight uses a production build and App Store Connect. These commands require the owner's accounts and were not run. Exported JavaScript is not an APK, IPA, or signed app.

Keep SDK 54 for this review baseline. The archived SDK 57 experiment is incomplete. Plan SDK upgrades separately with native-device validation and an appropriate EAS build image; do not run `npm audit fix --force`.

## Where to start reading

| Area | Files |
|---|---|
| Boot, navigation, state | `App.tsx`, `src/navigation/MainTabNavigator.tsx`, `src/context/MealContext.tsx` |
| Capture and review | `src/screens/CameraScreen.tsx`, `src/screens/EstimateScreen.tsx` |
| Venue discovery and menus | `src/services/venueService.ts`, `restaurantService.ts`, `menuService.ts`; `src/data/campuses.ts`, `chainMenus.ts` |
| Memory and persistence | `src/services/venueMemoryService.ts`, `correctionMemoryService.ts`; `src/storage/` |
| Networking | `src/config/api.ts`, `src/services/apiClient.ts`, `visionService.ts` |
| Backend and AI | `server/index.js`, `server/services/aiProvider.js`, `publicMenuFetch.js`, `entitlementService.js` |
| Tests and CI | `*.test.ts`, `*.test.js`, `.github/workflows/ci.yml` |

Read `../Docs/FULL_REPORT.md`, `../Docs/CHANGES.md`, and `../Docs/CLAUDE_REVIEW_PROMPT.txt` for current priorities. The older project documents are under `../History/Legacy-Project-Notes` and contain superseded setup, security, feature, and deployment claims. `AGENTS.md` and `CLAUDE.md` provide coding conventions.
