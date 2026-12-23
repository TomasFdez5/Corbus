---
version: alpha
name: CorBus · Señal
description: Real-time bus arrivals for Córdoba. Calm slate-navy surfaces with a tempered amber signal, inspired by stop arrival displays.
colors:
  # Light theme (default)
  primary: '#1B2A3F'
  on-primary: '#F2C14E'
  brand-amber: '#F2C14E'
  live: '#2C4A6E'
  background: '#F3F5F8'
  surface: '#FAFBFC'
  surface-muted: '#E8ECF1'
  on-surface: '#1B2A3F'
  on-surface-muted: '#4F5F75'
  outline: '#DCE2EA'
  outline-input: '#7D8CA1'
  focus-ring: '#2C4A6E'
  error: '#B42318'
  on-error: '#FAFBFC'
  # Dark theme (data-theme="dark")
  primary-dark: '#EBC36A'
  on-primary-dark: '#111A26'
  brand-amber-dark: '#EBC36A'
  live-dark: '#EBC36A'
  background-dark: '#111A26'
  surface-dark: '#1A2533'
  surface-muted-dark: '#223044'
  on-surface-dark: '#E4E9F0'
  on-surface-muted-dark: '#A3AFC0'
  outline-dark: '#2A3749'
  outline-input-dark: '#66768C'
  focus-ring-dark: '#EBC36A'
  error-dark: '#F2867A'
  on-error-dark: '#111A26'
typography:
  display-eta-xl:
    fontFamily: Hubot Sans
    fontSize: 40px
    fontWeight: 800
    lineHeight: 1
    fontFeature: '"tnum" 1'
  display-eta:
    fontFamily: Hubot Sans
    fontSize: 28px
    fontWeight: 800
    lineHeight: 1
    fontFeature: '"tnum" 1'
  headline-lg:
    fontFamily: Hubot Sans
    fontSize: 28px
    fontWeight: 800
    lineHeight: 1.1
    letterSpacing: -0.01em
  headline-md:
    fontFamily: Hubot Sans
    fontSize: 24px
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: -0.01em
  title-md:
    fontFamily: Hubot Sans
    fontSize: 18px
    fontWeight: 700
    lineHeight: 1.3
  body-lg:
    fontFamily: Mona Sans
    fontSize: 18px
    fontWeight: 400
    lineHeight: 1.55
  body-md:
    fontFamily: Mona Sans
    fontSize: 16px
    fontWeight: 400
    lineHeight: 1.5
  label-md:
    fontFamily: Mona Sans
    fontSize: 14px
    fontWeight: 600
    lineHeight: 1.3
  line-code:
    fontFamily: Hubot Sans
    fontSize: 16px
    fontWeight: 700
    lineHeight: 1
    fontFeature: '"tnum" 1'
rounded:
  sm: 6px
  md: 8px
  lg: 10px
  xl: 14px
  full: 9999px
spacing:
  xs: 4px
  sm: 8px
  md: 12px
  lg: 16px
  xl: 24px
  2xl: 32px
  touch: 44px
components:
  button-primary:
    backgroundColor: '{colors.primary}'
    textColor: '{colors.on-primary}'
    typography: '{typography.label-md}'
    rounded: '{rounded.lg}'
    height: '{spacing.touch}'
    padding: 16px
  button-primary-dark:
    backgroundColor: '{colors.primary-dark}'
    textColor: '{colors.on-primary-dark}'
    typography: '{typography.label-md}'
    rounded: '{rounded.lg}'
    height: '{spacing.touch}'
    padding: 16px
  button-secondary:
    backgroundColor: '{colors.surface-muted}'
    textColor: '{colors.on-surface}'
    typography: '{typography.label-md}'
    rounded: '{rounded.lg}'
    height: '{spacing.touch}'
    padding: 16px
  button-secondary-dark:
    backgroundColor: '{colors.surface-muted-dark}'
    textColor: '{colors.on-surface-dark}'
    typography: '{typography.label-md}'
    rounded: '{rounded.lg}'
    height: '{spacing.touch}'
    padding: 16px
  card:
    backgroundColor: '{colors.surface}'
    textColor: '{colors.on-surface}'
    rounded: '{rounded.xl}'
    padding: 20px
  card-dark:
    backgroundColor: '{colors.surface-dark}'
    textColor: '{colors.on-surface-dark}'
    rounded: '{rounded.xl}'
    padding: 20px
  arrival-row:
    backgroundColor: '{colors.surface}'
    textColor: '{colors.on-surface}'
    typography: '{typography.body-md}'
    height: '{spacing.touch}'
    padding: 12px
  arrival-row-dark:
    backgroundColor: '{colors.surface-dark}'
    textColor: '{colors.on-surface-dark}'
    typography: '{typography.body-md}'
    height: '{spacing.touch}'
    padding: 12px
  arrival-eta:
    textColor: '{colors.on-surface}'
    typography: '{typography.display-eta}'
  line-badge:
    typography: '{typography.line-code}'
    rounded: '{rounded.sm}'
    padding: 6px
    width: 44px
  live-indicator:
    textColor: '{colors.live}'
    typography: '{typography.label-md}'
  live-indicator-dark:
    textColor: '{colors.live-dark}'
    typography: '{typography.label-md}'
  stop-board:
    backgroundColor: '{colors.surface}'
    textColor: '{colors.on-surface}'
    rounded: '{rounded.xl}'
  stop-board-dark:
    backgroundColor: '{colors.surface-dark}'
    textColor: '{colors.on-surface-dark}'
    rounded: '{rounded.xl}'
  bottom-nav:
    backgroundColor: '{colors.surface}'
    textColor: '{colors.on-surface-muted}'
    typography: '{typography.label-md}'
    height: 64px
---

# CorBus · Señal

## Overview

CorBus answers one question for someone standing at a bus stop in Córdoba: _how long until my bus?_ The interface is a responsive website designed mobile-first; phones at the stop, often outdoors and on poor coverage, are the primary context.

The home is the rider's stop, not the map: CorBus answers "¿cuándo pasa?" (saved, recent or nearby stops, with live minutes) before it shows the network, and the map loads only when asked for.

Personality: **modern, useful, clear**. The palette, "Señal", borrows from the amber-on-dark arrival displays found at stops, softened so it stays comfortable to read for long periods and in dark mode. Surfaces are tinted slate-navy neutrals (never pure white or pure black), with a single amber accent reserved for primary actions and the live signal.

Principles:

- Stops first: the first screen answers "¿cuándo pasa?" for the rider's stops, without waiting for the map.
- Content first: arrival times and line codes are the largest, heaviest elements on screen.
- Within thumb reach: frequent actions live in the bottom third (navigation, stop actions, drawers); the top is for reading.
- Every number says where it comes from: live, scheduled, unconfirmed, stale or offline, in words and shape, never color alone.
- Street words: "pasa en 5 min", "hacia Sector Sur", "va desviada"; never "trip" or "ETA". See Voice.
- Calm by default: color is used sparingly so that official line colors and alerts stand out.
- Legible outdoors: large type, AA contrast or better in both themes, touch targets of at least 44 px.
- Theme follows the operating system (`prefers-color-scheme`) until the rider picks one with the header toggle; the choice is remembered on the device. The basemap switches with it (OpenFreeMap Positron / Dark).

## Voice

Written for anyone in Córdoba reading at a stop: older people, visitors with basic Spanish, daily riders. Spanish from Spain, short sentences, one idea per line.

- **Impersonal address.** No "tú" and no "usted": "A 5 min andando", "Salir ahora", "Paradas guardadas", "La ubicación se activa en los ajustes del navegador". Step instructions use the infinitive ("Coger el C2", "Bajar en…").
- **Errors say what happened and what to do next**, without blaming a cause the app cannot know ("Puede ser la conexión. Se puede volver a intentar."). A retry is a "Reintentar" button, never only an instruction.
- **No filler**: no enthusiasm, no "¡Listo!", no em dashes, no English capitalisation. Ranges in words: "de 06:30 a 23:00", "cada 12 a 18 min".
- Accessible names match the visible label.

Glossary (use these, not their variants):

| Concept             | Term                                                  |
| ------------------- | ----------------------------------------------------- |
| Vehicle             | autobús (never "bus" or "buses")                      |
| Planner             | Cómo ir · "Cómo ir hasta aquí" from a stop            |
| Rider's position    | la ubicación · "Ubicación actual" as a planner point  |
| Following a bus     | "Ver por dónde va"                                    |
| Schedule-based time | "Programado" in rows; "según el horario" elsewhere    |
| No trips            | "Sin servicio hoy"                                    |
| Stop number         | número de parada ("el número del poste" in help text) |
| Trip steps          | Pasos                                                 |
| Units               | "min", "hora"; never "h"                              |
| Missing the bus     | "No da tiempo"                                        |

## Colors

Tokens without a suffix are the light theme; tokens ending in `-dark` are their dark-theme counterparts. Implementation lives in `src/styles/globals.css`, mapped onto shadcn/ui variables; both files must stay in sync.

- **Primary / on-primary** (`#1B2A3F` / `#F2C14E` light, `#EBC36A` / `#111A26` dark): the main action. In light mode the amber cannot be a fill (1.5:1 against the background), so the button inverts to navy with amber text, like an arrival display.
- **Brand amber** (`#F2C14E`, dark `#EBC36A`): the only accent. Use for primary actions, focus in dark mode, and the live signal. Never as a shape that could be confused with a line badge (line 08 is yellow).
- **Live** (`#2C4A6E` light, `#EBC36A` dark): text-safe color for "en directo" labels.
- **Background / surface / surface-muted**: three neutral levels (page, cards, subtle fills and hover states).
- **On-surface / on-surface-muted**: primary and secondary text. Muted text passes AA on every surface (≥ 5.5:1).
- **Outline** (`#DCE2EA`, dark `#2A3749`): decorative dividers and card borders only. **Outline-input** (`#7D8CA1`, dark `#66768C`) is the 3:1 boundary for form controls.
- **Error** (`#B42318`, dark `#F2867A`): validation and failure states only, never for delays.

Measured contrast (WCAG): text on background 13.3:1 light / 14.3:1 dark; primary button 8.6:1 light / 10.5:1 dark; muted text 6.0:1 light / 7.9:1 dark.

Naming note: shadcn's `accent` variable is the hover/selected surface (`surface-muted`), not the brand amber. The brand amber is exposed in Tailwind as `brand-amber`; the live color as `live`.

### Official line colors

Every route has an official color from the static GTFS (`route_color`). They are data, not part of this palette, and must be shown as provided because riders recognise them from buses and stops. Rules:

- The line code (`C2`, `08`, `101`) is always visible; color only reinforces it. Several lines share a color (12 lines are black; C2 and 46 match; O1 and O2 match).
- Badge text color is computed (black or white, whichever has higher contrast); `route_text_color` is ignored because some official pairs fail AA (lines 11 and 12).
- Every badge has a 1 px inset ring using `line-ring` (dark text color at ~20% opacity) so black badges stay visible in dark mode and pale badges in light mode.

## Typography

Two variable families from the same superfamily, both OFL and self-hosted via Fontsource:

- **Hubot Sans** for headlines, arrival times and line codes: wide, sturdy, reads well at a distance.
- **Mona Sans** for body text and labels: neutral and compact.

Rules:

- Any number that updates or aligns (minutes, stop numbers, times, line codes) uses tabular figures (`tabular-nums` / `"tnum"`), so values do not jump when they refresh.
- Base size is 16 px: rows, buttons and fields. Details (a row's second line, the source of a number, notices, section titles) are 14 px; nothing of content goes below that.
- Headlines use `text-wrap: balance` and slight negative tracking; labels never go below 14 px.
- Sizes come only from this ramp: 40 (first arrival's minutes, `text-eta-xl`), 28 (the other minutes, `text-eta`), 24 (every screen title and the stop's name), 20 (small minutes, the home board's stop name), 16, 14 px. No literal sizes in between. The minutes are always the biggest type on a screen.
- Tailwind: `font-heading` (Hubot Sans) and `font-sans` (Mona Sans, default). `h1`–`h3` default to `font-heading`.

## Layout

Mobile-first, single centered column. Base styles target phones; larger screens are enhanced with `md:` and `lg:` breakpoints, never the other way round.

- Phones: one screen at a time, with a 64 px bottom navigation (plus the safe-area inset): Paradas · Líneas · Cómo ir · Mapa. Search ("Parada, número o línea", always at the top of the home), "Paradas cercanas" and detail screens stack on top with a back button named after its destination ("‹ Paradas", "‹ Líneas", "‹ Parada" for a line opened from a stop); over the map, whose origin varies, it reads "Volver". The system back button works because every screen is a history entry.
- `md`: same structure, content limited to `max-w-xl` and centered.
- `lg`: a 26 rem panel on the left with top tabs (Paradas · Líneas · Cómo ir) and the map always visible on the right, framing whatever the panel shows.
- Side gutter: at least 16 px, extended by `env(safe-area-inset-*)` for notched devices.
- Spacing follows the 4 px scale in the tokens; vertical rhythm between sections is 16–24 px.
- On wider screens, secondary sections may form a two-column grid; the stop search always spans the full row.

## Elevation & Depth

Flat. Hierarchy comes from tinted surface levels (background → surface → surface-muted) and 1 px outlines, not shadows. Shadows are reserved for floating layers (popovers, sheets, dialogs) and should stay soft and low.

## Shapes

Moderately rounded: 10 px for controls (`rounded-lg`), 14 px for cards (`rounded-xl`), 6 px for line badges, fully rounded only for status dots and floating pills. Do not round every element the same; radius signals what is a separate object.

## Components

- **Buttons**: two sizes only: 44 px (`default`) and 56 px (`lg`, for a single call to action such as the first-visit "Usar la ubicación"); radius 10 px, label 16 px bold. Primary uses `primary`/`on-primary`; secondary is a `surface-muted` fill with no border and is the default for every other action; ghost for header actions. One primary button per view. No per-screen overrides of height, weight or radius.
- **Cards and lists**: `surface` with an `outline` border and 14 px radius (`rounded-xl`, never a literal); used to group a section, not to wrap every element. A list of tappable rows is one card (`RowList`) with a hairline between rows, never a stack of separate cards.
- **Rows**: every tappable row is an `ItemRow` (min 56 px, 16 px side padding, optional leading badge or icon, trailing time, chevron when it opens something). Its text is `RowTitle` (16 px semibold) and `RowMeta` (14 px muted). A stop is always a `StopItem`: name, "hacia … · Parada N", and what the list adds (badges, walk, next bus).
- **Titles**: one `ScreenTitle` size (24 px) for every screen, the stop's name included. Every section inside a screen uses `SectionTitle` (14 px semibold, muted, with generous space above it and 12 px below).
- **Fields**: one `SearchField` (56 px, 3:1 outline, 10 px radius) for search, filters and the ends of a trip; the Home's search is a button drawn the same way.
- **Segmented control**: one `DirectionPicker` ("hacia X | hacia Y") wherever a line's direction is chosen.
- **Callout and empty state**: `Callout` is the one muted block for a notice, the walk to the stop or "Llega a…"; `EmptyState` is plain text with an optional icon, never a dashed box.
- **Stop board**: a regular card (`surface`, `outline` border, 14 px radius); there is no special dark surface. Header: short stop name (Hubot 800) and "hacia {destinos} · {número}". On the home the whole board is one card under "Paradas guardadas" whose header opens the stop, with 3 arrivals. On the stop screen the header sits on the page and only the arrivals are a card, all of them, directly under the title; the stop's actions (the walk, "Ver en el mapa", "Cómo ir hasta aquí") come after, then "Líneas en esta parada" (one plain row per line that opens the line, in the stop's direction). With no bus in the next hour the card adds "Siguientes autobuses" with the next scheduled passes, tomorrow's included.
- **Arrival row**: 64 px high. Line badge; destination (16 px, 600) with its source below (14 px) ("● En directo", "Programado", "○ Sin confirmar", plus occupancy and "Quizá no dé tiempo" when they apply; "○ Última lectura" replaces "En directo" when the data is no longer refreshing); the minutes right-aligned in `display-eta` (`display-eta-xl` for the first arrival) with a smaller "min"; only the first arrival shows the clock time underneath. Under 45 s the minutes become "Llegando" in `live`. Rows are never tappable: every arrival looks and behaves the same, and the map is reached with the stop's own "Ver en el mapa". The badge has the same width on every row (the first row only enlarges its minutes); "Llegando" keeps the minutes' weight, and the dot of "En directo" pulses (the word itself never fades). Only the next bus is announced in an `aria-live="polite"` region, never the whole list.
- **Line badge**: official route color, computed text color, `line-ring` inset ring, Hubot Sans 700 with tabular figures, minimum width 44 px. Sizes: `sm` (informative only), `md`, `lg` (52 × 40, first arrival and headers).
- **Line sheet** (a line's screen, modelled on the printed sheets at the stops): the line badge at `xl` (56 px) beside its name in sentence case; opened from a stop it starts in that stop's direction, marks it "Parada consultada" and leads with its times today; collapsible detours; a two-option direction picker ("hacia {destino}", equal-height boxes that wrap rather than break); the main route as a vertical line of the official color with a dot per stop (terminals larger and bold) and the live buses as color discs on the stop they are heading to, both tappable; then "Frecuencias": weekdays, Saturdays, Sundays and holidays with "de {first} a {last}" departures from the head of the line and "cada N min" ("cada N a M min" when it varies), today's row tinted. No map and no exact times on phones; the desktop map draws the line.
- **Stop naming**: every stop is shown with "hacia {destinos}" (the most common headsigns of the trips that stop there), so stops with the same name can be told apart without knowing their number.
- **Navigation**: on phones a bottom bar with four destinations (Paradas · Líneas · Cómo ir · Mapa), icon and label, current one marked with `aria-current` and a `muted` pill, never hidden. On desktop the map is always beside the panel, so the panel's tabs are the other three.
- **Sync pill**: nothing while the data is fresh. Only after 30 s without a successful update (at once when the app is opened offline) a small outline pill (14 px) appears in the header (and over the map): "Sin conexión" or "Hace 45 s", always with the refresh icon as the tap cue (it must fit beside the logo at 320 px); its accessible name adds "Actualizar" and a tap reloads. "No GPS right now" is a one-line muted note on the home, not a pill.
- **Notices** (detours, data state, errors): quiet. `muted` surface, 10 px radius, 14 px text, 16 px icon, semibold title and muted body; data-state notes are a single muted line with an icon. The "no GPS right now" note only appears when saved stops with times are on the page. Detours on the home only appear when they affect a saved stop; on the stop screen they are collapsible. No warning hue, no thick rules.
- **Update notice**: a `Callout` under the header, "Hay una versión nueva" with a secondary "Actualizar" button. In the page flow, never over the content; nothing reloads until it is tapped.
- **Install option**: the last section of Paradas, Líneas and Cómo ir (its form, not the trip options), below everything else because it shows up late and must not move anything, a card with the app icon, the rider's own question ("¿Cuánto le queda al autobús?", never the technology) and "Con CorBus a mano, se sabe con un toque.", then a secondary "Instalar CorBus" button where the browser can install, or the steps for iPhone and iPad. Never a dialog on opening; hidden once installed.
- **Live indicator**: text "En directo" in `live`, preceded by a small dot; never color alone.
- **shadcn/ui components** inherit these tokens through `globals.css`; add them with `pnpm dlx shadcn@latest add <component>` and avoid hard-coded colors.

### Map

- **The map is a view**, not the home: the Mapa tab on phones, always visible on desktop. MapLibre loads only when it is first shown. OpenFreeMap Positron (light) or Dark.
- **Routes**: with nothing selected, every route thin and translucent in its official color. One line at a time can be selected (from the line list): it is drawn thicker and alone, with their stops ringed in the line color from zoom 13. All stops show as small surface dots from zoom 15.
- **Bus marker**: a capsule with the line code (the badge's sibling): official color, computed text color, 2.5 px `card` outline so it reads on any basemap; it grows with zoom (60 % at z11, 80 % at z13, 100 % from z15). Buses positioned from the schedule (no GPS) are hollow: `card` fill, dashed border in the line color, code in `foreground`. The followed bus is larger with a `foreground` ring. There is no direction arrow (the feed has no bearing): direction is told in words ("hacia Sector Sur"). Buses glide between GPS readings.
- **Followed bus**: only that bus and its trip remain; the travelled part of the path is faded, the rest is solid, its stops are ringed (terminals larger). Its sheet (phones) or panel (desktop) leads with "Llega a {parada consultada} en N min" when opened from a stop.
- **Sheets**: on phones, bus, line and line-list details rise from the bottom above the navigation (at most 62 % of the screen). On desktop they are the left panel.
- **Line panel**: the line's detours, the direction picker and the stops with the buses running now. There is no grid of times: the stop's own answer is its arrivals and, when there are none in the next hour, "Siguientes autobuses".

## Motion

Short and purposeful; every animation has a reduced-motion equivalent (`prefers-reduced-motion: reduce`).

| Motion                    | Default                             | Reduced              |
| ------------------------- | ----------------------------------- | -------------------- |
| Entering a stacked screen | 24 px slide + fade, 200 ms ease-out | Instant              |
| "Llegando"                | Opacity pulse, 1.6 s                | Static               |
| Buses on the map          | Glide between readings              | Jump on each reading |
| Map framing               | `fitBounds`/`easeTo` 600 ms         | Instant              |
| Loading skeleton          | Shimmer                             | Static               |

## Do's and Don'ts

- Do keep amber for the main action and the live signal; one amber element per area of the screen.
- Do say where each number comes from in words and shape (● live, ○ unconfirmed, dashed outline for schedule-based buses).
- Do keep actions below the content they act on and within thumb reach.
- Do show line codes next to every line color.
- Do use tabular figures for anything numeric that refreshes.
- Do check new color pairs against WCAG AA in both themes.
- Don't use pure white (`#FFFFFF`) or pure black (`#000000`) for surfaces or text.
- Don't introduce new accent hues; use semantic tokens (`error`) only for their meaning.
- Don't render amber as a badge or pill that could be mistaken for line 08.
- Don't rely on `route_text_color` from GTFS without checking contrast.
- Don't hard-code hex values in components; use Tailwind utilities backed by the tokens.
- Keep a stop's own actions few and compact, and never let them look like the navigation tabs (different icons and wording).
