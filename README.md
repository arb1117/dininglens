# DiningLens

DiningLens is a food logger for college students. Take a photo of a meal, scan a barcode, or photograph a nutrition label, and it logs calories, protein, carbs and fat. It uses dining-hall and restaurant menus as context when it can find them.

It's an **Expo SDK 54** React Native app (React Navigation, not Expo Router) with a small **Express** backend. The backend calls Claude for image analysis, so API keys never ship in the app.

> **Status: closed beta in development.** There is no hosted backend yet and no app-store build. Everything runs locally. Data stays on the phone, with no accounts or cloud sync.

## Features

- **Meal photos:** AI identifies items and portions, which you can adjust.
- **Nutrition labels:** reads calories and macros straight from a photo of the label.
- **Barcodes:** looks up products in Open Food Facts.
- **Food search:** USDA FoodData Central and Open Food Facts, plus your own custom foods and saved meals.
- **Venue context:**
  - Published menus for supported dining halls.
  - Built-in menus for major chains.
  - Nearby-restaurant detection via OpenStreetMap.
- **Tracking:** goals, history with undo, weight, water and exercise.
- **Coach chat:** 3 messages a day during the beta.

The app labels where each number came from (AI estimate, label, barcode, published menu, chain menu, or estimated from menu text).

## Quick start

You need **Node 24** and **git**. To run the app, you need **Android Studio** with an emulator, or an Android phone. You also need an **Anthropic API key** (platform.claude.com → API keys).

```bash
git clone https://github.com/arb1117/dininglens.git
cd dininglens
npm ci
npm ci --prefix server        # backend's pinned dependencies, the same ones CI and deployment use
cp .env.example .env          # Windows PowerShell: Copy-Item .env.example .env
```

Edit `.env`:

```
NODE_ENV=development
BETA_OPEN_ACCESS=true
ANTHROPIC_API_KEY=your-key-here
EXPO_PUBLIC_PROXY_URL=http://10.0.2.2:3001
```

`10.0.2.2` is how the Android emulator reaches your computer. On a real phone, use your computer's LAN IP, e.g. `http://192.168.1.20:3001`.

`USDA_API_KEY` is optional; without it, search falls back to USDA's rate-limited demo key. Restaurant detection needs no key. Never commit `.env`. Never put secrets in `EXPO_PUBLIC_*` values, because those are bundled into the app.

Run the backend and the app in two terminals:

```bash
npm run server     # http://localhost:3001/health should return {"status":"ok"}
npm start          # then press "a" to open the Android emulator
```

**Opening it:**
- **Android emulator:** Expo installs the matching Expo Go automatically.
- **Android phone:** needs the Expo Go build for SDK 54 (see expo.dev/go) and the same Wi-Fi network.
- **iPhone:** the App Store's Expo Go generally doesn't support SDK 54, and a real build needs the Apple Developer Program.

Don't upgrade the SDK to work around this. SDK upgrades need their own planned change.

The emulator has no real camera, so use the gallery button to pick photos. It runs the same analysis.

## Checks

```bash
npm run check      # TypeScript + server syntax
npm run lint       # ESLint, app and server
npm test           # Jest: app and server projects
npm run smoke:backend -- http://localhost:3001   # health and auth checks, no paid AI calls
```

CI runs the dependency audit, typecheck, lint and tests on every PR. Passing tests don't establish real-device behavior or nutrition accuracy.

## Contributing

1. Read `AGENTS.md` and `CLAUDE.md` first. They hold the project rules. Examples:
   - all storage goes through `src/storage/storageClient.ts`;
   - all backend calls go through `apiFetch()`;
   - every server route validates input with Zod;
   - external HTTP calls use `AbortSignal.timeout`.
2. Work on a branch and open a PR into `main`.
3. `main` is protected: the CI **check** must pass before anything merges, admins included. Turn on **Enable auto-merge** on your PR to merge automatically once CI is green.

Keep Expo SDK 54 until a dedicated upgrade is planned, and never run `npm audit fix --force`.

## Project layout

| Area | Files |
|---|---|
| Boot, navigation, state | `App.tsx`, `src/navigation/MainTabNavigator.tsx`, `src/context/MealContext.tsx` |
| Capture and review | `src/screens/CameraScreen.tsx`, `src/screens/EstimateScreen.tsx` |
| Venues and menus | `src/services/venueService.ts`, `restaurantService.ts`, `menuService.ts`; `src/data/campuses.ts`, `chainMenus.ts` |
| Memory and storage | `src/services/venueMemoryService.ts`, `correctionMemoryService.ts`; `src/storage/` |
| Networking | `src/config/api.ts`, `src/services/apiClient.ts`, `visionService.ts` |
| Backend | `server/index.js`; `server/services/aiProvider.js`, `osmPlaces.js`, `publicMenuFetch.js`, `entitlementService.js` |
| Tests and CI | `*.test.ts`, `*.test.js`, `.github/workflows/ci.yml` |
| Docs | `docs/BETA_TEST_PLAN.md`, `docs/privacy.html` |

## Deploying (not done yet)

**Backend:** `server/` has its own `package.json` and lockfile.
- `render.yaml` describes a Render web service:
  - build command: `npm ci --prefix server --omit=dev`;
  - start command: `npm run server`;
  - Node 24.
- The `Dockerfile` installs only backend dependencies.
- Set `ANTHROPIC_API_KEY` (and optionally `USDA_API_KEY`) on the host, and check that `/health` returns `{"status":"ok"}`.
- The URL in `eas.json`, `https://dininglens-api.onrender.com`, isn't live yet.

**App builds:** use EAS once a backend is live: `npx eas-cli build --profile preview --platform android`. The Android preview profile builds an installable APK. iOS needs Apple provisioning or TestFlight. Update `EXPO_PUBLIC_PROXY_URL` in every `eas.json` profile to the real backend URL first.

## Data sources and credits

- **Anthropic Claude:** meal photos, labels, AI search fallback and coach.
- **USDA FoodData Central** and **Open Food Facts:** food search and barcodes.
- **OpenStreetMap:** nearby restaurants, via public Overpass servers. Restaurant data © OpenStreetMap contributors, available under the Open Database License. Public Overpass servers have busy periods; the app then simply detects no venue.
- **Dining-hall menus:** the campus's public menu service, for supported venues only.

Privacy policy draft: `docs/privacy.html`.

## License

See [LICENSE](LICENSE).
