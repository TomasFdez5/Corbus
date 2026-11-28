# CorBus

**Real-time urban buses for Córdoba, Spain.**

CorBus is a mobile-first web app that tells you when your bus is coming. Open it at the stop and see the next arrivals at a glance, without scanning a QR code, signing up or installing anything.

> CorBus is an independent personal project. It is **not** an official app of Aucorsa or of the City of Córdoba.

## Features

- **Live arrivals**: the next buses at any stop, with real-time predictions when the bus reports its position and scheduled times otherwise.
- **Your stops**: save the stops you use and see them first every time you open the app. Nearby stops appear automatically when location access is allowed.
- **Lines**: every line with its stops, the buses running now and how often it runs on weekdays, Saturdays and Sundays.
- **Trip planner**: how to get from where you are to any stop, combining walking and bus.
- **Live map**: every bus on the map. Follow one to see where it is and when it will reach your stop.
- **Detours**: official service alerts, shown where they matter.
- **Shareable links**: any stop, line or bus can be shared as a link.
- **Private by design**: no accounts and no tracking. Saved stops and settings stay on your device, and your location never leaves it.
- **Built for the street**: large, readable text, light and dark themes, accessible markup and compact data (about 150 KB for the network and 30 KB per service day, gzipped) that keeps working on poor mobile coverage once loaded.

## Tech stack

[Astro](https://astro.build), [React](https://react.dev), [TypeScript](https://www.typescriptlang.org), [Tailwind CSS](https://tailwindcss.com), [MapLibre GL JS](https://maplibre.org) with [OpenFreeMap](https://openfreemap.org) tiles, and [Vitest](https://vitest.dev). Deployed on [Vercel](https://vercel.com).

## Getting started

### Prerequisites

- [Node.js](https://nodejs.org), the version pinned in [`.nvmrc`](.nvmrc).
- [pnpm](https://pnpm.io), the version pinned in `package.json` (you can enable it with `corepack enable`).
- A free API key from Spain's [National Access Point for transport data](https://nap.transportes.gob.es) (NAP), used to download the timetable.

### Setup

```bash
git clone <repository-url> corbus
cd corbus
pnpm install
```

Create a `.env` file in the project root with your NAP key:

```bash
NAP_API_KEY=your-key-here
```

Download the timetable data and start the development server:

```bash
pnpm gtfs:build
pnpm dev
```

The app runs at <http://localhost:4321>.

> The published timetable only covers a few weeks ahead, so run `pnpm gtfs:build` regularly to keep it up to date.

### Scripts

| Command             | Description                             |
| ------------------- | --------------------------------------- |
| `pnpm dev`          | Start the development server            |
| `pnpm build`        | Build for production                    |
| `pnpm preview`      | Preview the production build locally    |
| `pnpm gtfs:build`   | Download and prepare the timetable data |
| `pnpm test`         | Run the test suite                      |
| `pnpm check`        | Type-check the project                  |
| `pnpm lint`         | Lint the code                           |
| `pnpm lint:fix`     | Lint and fix what can be fixed          |
| `pnpm format`       | Format the code                         |
| `pnpm format:check` | Check the formatting without writing    |

## Contributing

Issues and pull requests are welcome. Before opening a pull request:

1. Make sure `pnpm check`, `pnpm lint`, `pnpm format:check`, `pnpm test` and `pnpm build` pass. Continuous integration runs the same checks.
2. Write commit messages following [Conventional Commits](https://www.conventionalcommits.org), for example `feat(stop): show occupancy`. A commit hook enforces this.
3. For visual changes, follow the design guidelines in [`DESIGN.md`](DESIGN.md).

## Data sources and attribution

CorBus uses open data published by **Aucorsa**, Córdoba's urban bus company:

- **Timetables, stops and routes** (GTFS) from dataset 1375 of Spain's [National Access Point for transport data](https://nap.transportes.gob.es/ConjuntoDato/Detail/1375) (NAP).
- **Real-time vehicle positions, arrival predictions and service alerts** (GTFS-Realtime) from Aucorsa's public feed.

The data is used under the terms published on the [dataset page](https://nap.transportes.gob.es/ConjuntoDato/Detail/1375), which require attribution. The app displays the following credit, and any fork or derived work must keep it:

> **Datos de Aucorsa vía el Punto de Acceso Nacional, datos explotados por CorBus. [Powered by MITRAMS](https://www.transportes.gob.es/).**

The licence also requires that the data is not presented as endorsed by the Ministry (MITRAMS) and that it is kept up to date.

CorBus is a personal, non-profit project and will stay so: no advertising, subscriptions or any other monetisation. Aucorsa's [legal notice](https://aucorsa.es/aviso-legal-y-politica-de-privacidad/) places its written content under CC BY-NC-SA (credit Aucorsa, no commercial use, derivatives under the same terms). It is not explicit about transit data, so CorBus follows it as the stricter reading. The compact data CorBus serves (`/datos/*.json`) is derived from the original feeds and is offered under the same conditions. Aucorsa's name and logo are not used.

Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, served by [OpenFreeMap](https://openfreemap.org).

Arrival times are predictions or scheduled times and may differ from the actual service. For official information, please refer to [Aucorsa](https://www.aucorsa.es).
