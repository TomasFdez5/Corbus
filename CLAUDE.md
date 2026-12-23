# CorBus

## 1. Project

CorBus is a responsive website (not a native app) designed mobile-first, to check Córdoba (Spain) urban buses (Aucorsa) in real time. Audience: people at a bus stop who cannot or do not want to scan the stop's QR code and just want to know how long until their bus arrives.

Principles:

- **Web, designed mobile-first.** It must work on any device, but the phone at the stop is the primary use case; larger screens progressively get more room (wider container, multi-column layouts).
- **One stop-first page.** A single-page app at `/` that opens on the rider's stops (saved, recent or nearby) with live arrivals, and loads the map on demand: bottom navigation on phones with four tabs (Paradas · Líneas · Cómo ir · Mapa; search opens from the home), a 26 rem panel plus an always-visible map on desktop.
- **Official data first**: stop arrivals and detours come from Aucorsa's GTFS-RT, computed on the server; the map interpolates bus positions in the browser from GPS readings (or the schedule when there is no GPS).
- **Large text readable outdoors**; the heavy map library loads once and the app works on poor mobile coverage after that.
- **No accounts, no push notifications, no stateful backend.** Saved stops, recent stops and settings live on the device (`localStorage`).
- **Shareable state in the URL hash**: `/#l=c2&p=143&b=<trip id>&v=mapa` (one line, stop, followed bus, view).

Data sources:

- **Static GTFS** (stops, routes, trips, stop times, shapes, calendar) from the Spanish National Access Point (NAP), dataset 1375. Downloaded with an API key and converted at build time into compact JSON in `src/data/gtfs/`. The feed validity window is short, so it must be refreshed regularly.
- **GTFS-Realtime** from Aucorsa (`https://api.aucorsa.es/GTFSRTapi/api/`), public, protobuf, no CORS (server proxy required), regenerated every ~11 s:
  - `vehicleposition`: GPS position, odometer, speed, occupancy, plate.
  - `tripupdate`: predicted arrivals for upcoming stops, keyed by `trip_id` + `stop_sequence` (no `stop_id`).
  - `alert`: detours per route/stop; no `active_period` and contains duplicates (must deduplicate).
- `trip_id` and `route_id` match between static GTFS and GTFS-RT.
- License (MITRAMS open-data licence) requires citing the source, saying whether data is raw or processed, and a "Powered by MITRAMS" link to https://www.transportes.gob.es/ in apps. The app shows: "Datos de Aucorsa vía el Punto de Acceso Nacional, datos explotados por CorBus. Powered by MITRAMS". It must not imply endorsement. Aucorsa's legal notice (CC BY-NC-SA on its content) is followed as the stricter reading: the project stays non-commercial (no ads, subscriptions or monetisation), credits Aucorsa, offers derived data under the same terms and never uses Aucorsa's name or logo as branding. This is not an official app.

Routes:

| Route                     | Render                          | Purpose                                                  |
| ------------------------- | ------------------------------- | -------------------------------------------------------- |
| `/`                       | Static shell + client-only app  | The whole app: stops, map, lines, timetables, planner    |
| `/datos/red.json`         | Prerendered                     | Network for the app: routes, stops, shapes, stop paths   |
| `/datos/dia/[fecha].json` | Prerendered, one per date       | Trips of one service day (map, planner, line timetables) |
| `/api/vehiculos`          | On demand (`prerender = false`) | Live buses (GPS) and detours of every line               |
| `/api/parada/[id]`        | On demand (`prerender = false`) | Official arrivals and detours of one stop                |

## 2. Commands

Node **24.22.1** (`.nvmrc`, `engines.node`) and **pnpm** (pinned via `packageManager`) are mandatory. Never use npm or yarn.

| Command             | What it does                                                        |
| ------------------- | ------------------------------------------------------------------- |
| `pnpm install`      | Install dependencies (also runs `prepare`)                          |
| `pnpm dev`          | Start the Astro dev server                                          |
| `pnpm build`        | Production build (static pages + Vercel output in `.vercel/output`) |
| `pnpm preview`      | Serve the production build locally                                  |
| `pnpm check`        | Type-check `.astro`, `.ts` and `.tsx` files (`astro check`)         |
| `pnpm lint`         | ESLint over the whole project; fails on any warning                 |
| `pnpm lint:fix`     | ESLint with autofix                                                 |
| `pnpm format`       | Format everything with Prettier                                     |
| `pnpm format:check` | Check formatting without writing                                    |
| `pnpm test`         | Run Vitest once                                                     |
| `pnpm gtfs:build`   | Download the static GTFS and convert it into `src/data/gtfs/`       |
| `pnpm prepare`      | Install Husky git hooks (runs automatically on install)             |

## 3. Stack

| Layer        | Choice                                                             |
| ------------ | ------------------------------------------------------------------ |
| Framework    | Astro (static output + on-demand endpoints), `@astrojs/vercel`     |
| Islands      | React                                                              |
| Language     | TypeScript (`astro/tsconfigs/strictest`)                           |
| Styles       | Tailwind CSS v4 (`@tailwindcss/vite`)                              |
| Components   | shadcn/ui (Radix base, CSS variables mapped to DESIGN.md tokens)   |
| Icons        | Lucide (`lucide-react`)                                            |
| Fonts        | Hubot Sans + Mona Sans (Fontsource, self-hosted variable fonts)    |
| Map          | MapLibre GL JS + OpenFreeMap tiles (Positron / Dark styles)        |
| PWA          | `@vite-pwa/astro` (`generateSW`), configured in `astro.config.mjs` |
| Validation   | Zod (through `astro/zod`)                                          |
| Shared state | none today; nanostores only if strictly needed                     |
| Tests        | Vitest                                                             |
| Hosting      | Vercel                                                             |

## 4. Structure

```
src/
├─ components/
│  ├─ ui/          # shadcn/ui components (generated by the shadcn CLI)
│  ├─ islands/     # React components hydrated with client:* directives
│  └─ *.astro      # static, zero-JS components
├─ data/gtfs/      # generated JSON from static GTFS (never edit by hand)
├─ domain/         # pure business logic + colocated tests (arrivals, delays, alerts…)
├─ server/         # GTFS-RT fetching, caching and Zod schemas (server only)
├─ layouts/        # page layouts (BaseLayout.astro)
├─ lib/            # small shared utilities (cn, time formatting, safe storage)
├─ pages/          # routes (Spanish public paths) and api/ endpoints
└─ styles/         # globals.css (Tailwind + shadcn theme tokens)
scripts/           # build-time scripts (GTFS download/conversion)
tests/fixtures/    # real GTFS-RT protobuf samples for tests
```

Local, untracked documentation lives in `docs/` (`product/`, `prompts/`, `internal/`). It is git-ignored; nothing in the code may depend on it.

## 5. Astro vs React

- The app is one React island, `src/components/islands/BusApp.tsx` (`client:only`), built from components in `src/components/app/`. Layouts and static shells stay in `.astro`.
- Every `client:*` directive must be justified in a comment.
- shadcn components used statically are rendered without `client:*` (HTML only, no JS).
- MapLibre, its worker and its CSS load on demand from `src/components/app/mapView.ts` (the CSS by URL, so Astro does not hoist it into `<head>`). Map logic stays in that wrapper; positions, delays and plans are pure functions in `src/domain/`.
- The first paint of the home (stop boards) must not depend on MapLibre: on phones the map loads only when a map view is first shown.
- Share state between islands only with `nanostores`, and only when unavoidable. Prefer page-level design that avoids shared state.

## 6. TypeScript

- `strictest` config. No `any` (explicit or implicit), no `@ts-ignore` / `@ts-expect-error`, no `eslint-disable` unless justified in a comment on the same line.
- Explicit types at public boundaries: component props, `/api/*` responses, formats of `src/data/gtfs/*.json`.
- Use `type` for data shapes. No `enum`: use unions of string literals.
- Import alias `@/*` → `src/*`.

## 7. Data and server

- Business logic lives in `src/domain/` as pure functions with tests.
- Server code lives in `src/server/` and is never imported from islands.
- Every external input is validated with Zod: GTFS-RT feeds, generated GTFS JSON, URL params.
- Times use the `Europe/Madrid` time zone. GTFS times past 24:00 are stored as seconds since the start of the service day.
- Geolocation is client-only and is never sent to the server.
- Secrets (`NAP_API_KEY`) only in environment variables / CI secrets, never in code or in the client bundle.
- API endpoints: `GET` only, validate `id` against known stops/routes, small JSON responses with CDN cache headers (`s-maxage`, `stale-while-revalidate`).

## 8. Styles and UI

- Tailwind only. Use `cn()` from `@/lib/utils` for conditional classes. No loose CSS outside `src/styles/globals.css`.
- Add shadcn components with `pnpm dlx shadcn@latest add <component>`; modify them as little as possible.
- **`DESIGN.md` is the source of truth for visual design** (palette "Señal", typography, components, do's and don'ts). Read it before any UI work. Token values in `src/styles/globals.css` mirror it; change both together.
- Theme: shadcn CSS variables mapped to the Señal tokens; `data-theme` on `<html>` picks light or dark (rider's choice in `localStorage`, the OS preference otherwise, set before first paint). Never hard-code hex values in components; MapLibre reads resolved token colors at runtime.
- Fonts: Hubot Sans (`font-heading`: headlines, ETAs, line codes) and Mona Sans (`font-sans`: body). Use `tabular-nums` for any number that refreshes or aligns.
- Brand amber (`bg-brand-amber`) is the only accent; shadcn's `accent` is a hover surface, not the brand color.
- Official line colors come from GTFS `route_color`: always show the line code, compute the badge text color for contrast (ignore `route_text_color`), and add the `line-ring` inset ring.
- Mobile-first: base styles target phones (single centered column); enhance for larger screens with `md:` / `lg:` breakpoints, never the other way round. Safe-area insets, touch targets ≥ 44 px (`min-h-11`), WCAG AA contrast, `aria-live` on auto-updating data.
- UI text is in Spanish.

## 9. Language, naming and comments

- Code, comments and documentation in English. UI text in Spanish; the app lives at `/` and its state is in the hash (`#p=143`).
- Typed, concise JSDoc (`@param {Type} name - …`, `@returns {Type} …`) only for public functions/types whose purpose is not obvious.
- Inline comments are single-line and explain _why_, never _what_. No commented-out code, no redundant comments.
- Components: `PascalCase.astro` / `PascalCase.tsx`. Modules: `camelCase.ts`. Tests: `*.test.ts` next to the file under test.

## 10. Quality

- **pre-commit** (Husky + lint-staged): Prettier `--write` and ESLint `--fix` on staged files only. No tests or type checks, to keep commits instant.
- **commit-msg** (commitlint, `@commitlint/config-conventional`): Conventional Commits are required, e.g.
  - `feat(parada): show occupancy in arrivals`
  - `fix(api): deduplicate detours`
  - `chore: update GTFS`
  - `docs: document stop endpoint`, `refactor(domain): …`, `test(domain): …`, `ci: …`
- Hooks run when the user commits.
- **CI** (GitHub Actions, every push and PR): `check`, `lint`, `format:check`, `test`, `build`. Everything must pass before merging.
- Tests are mandatory for `src/domain/` and the GTFS parser. Presentational components are not tested.

## 11. Performance

- The browser gets compact data: the network (~150 KB gzip) once and one schedule file per service day (~30 KB gzip), never the full server schedule. Stop arrivals arrive precomputed from the server.
- Live data is polled (paused when the tab is hidden); no WebSockets.
- No new dependencies without approval. Prefer platform APIs.

### Service worker

- Precached: the shell of `/`, its JS, CSS and fonts. MapLibre is cached on first use; `/datos/*` is `NetworkFirst`; `/api/*` is never cached, so old arrivals cannot pass for live ones. Map tiles are not cached.
- `build.client` must stay equal to `outDir`: the PWA integration writes to one and the Vercel adapter publishes the other.
- `red.json` and the day files carry the same `version`; `decodeDay` rejects a day from another one.
- A new version waits until the rider taps "Actualizar", so an old app can read freshly deployed `/datos` and `/api`. Never change those formats incompatibly under the same path: publish a new one.
- Removing the integration does not uninstall the service worker from devices: publish a `/sw.js` that unregisters itself.
- App icons (`public/pwa-*.png`, `apple-touch-icon.png`) are rendered from `favicon.svg`; the maskable and Apple ones with square corners.

## 12. Workflow

- Read existing code before changing it.
- Present a short plan before any non-trivial change and wait for approval.
- Do not install or remove dependencies, or touch external systems, without confirmation.
- **Claude never runs git commands** (`init`, `add`, `commit`, `push`, branches…). Version control is handled by the user.
