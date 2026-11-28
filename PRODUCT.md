# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Anyone in Córdoba (Spain) who needs to know when an Aucorsa urban bus is coming, without effort. The defining scene: a person standing at a bus stop, often in strong sun, in a hurry, sometimes with one hand busy, who cannot or does not want to scan the stop's QR code.

Audiences the product must serve equally:

- **Older people**: little phone fluency; need large text, few choices per screen and no jargon.
- **Tourists and visitors**: do not know the lines or the stop names; may have basic Spanish.
- **Students and workers**: daily riders who repeat the same trips and want the answer immediately.

Success: any of them gets "how long until my bus" at a glance, easily and intuitively, with no learning.

## Product Purpose

Show official Aucorsa arrival times for the rider's stops in real time, plus the live map of buses, line timetables and a trip planner ("Cómo ir"). It exists because the official channels (app, stop QR) add friction for someone already waiting at the stop.

## Positioning

- Nothing to install: a web page that opens instantly, no app download and no QR scan.
- Opens straight on the rider's stops, with the minutes in large type.
- Live map: shows where each bus actually is, not only the minutes.
- Trip planner: says which line to take and when to leave.

Not an official Aucorsa product.

## Operating Context

- Used outdoors, standing, on a phone, often on poor mobile coverage; larger screens are secondary.
- Sessions are seconds long: open, read the minutes, close.
- Stops are identified by name or by the number on the stop pole.

## Capabilities and Constraints

- No accounts, no push notifications, no stateful backend; saved stops, recent stops and settings live on the device.
- Data: static GTFS from the Spanish National Access Point and Aucorsa GTFS-Realtime; attribution "Datos de Aucorsa vía el Punto de Acceso Nacional, datos explotados por CorBus. Powered by MITRAMS" (linking to https://www.transportes.gob.es/) is mandatory.
- Geolocation stays on the device and is never sent to the server.
- Search engine visibility (SEO) is not a goal for now; it is a possible extra later.

## Brand Commitments

- Name: CorBus. Visual identity is defined in DESIGN.md ("Señal").
- Voice: Spanish from Spain, plain street vocabulary ("autobús", "parada", "línea", "andando"), short sentences readable at a glance.
- Address: impersonal. Avoid "tú" and "usted" ("A 5 min andando", "Elegir una parada"); never mix forms.

## Evidence on Hand

- Real official data only (GTFS and GTFS-RT). No testimonials, user counts, ratings or claims of partnership with Aucorsa exist; never fabricate them.

## Product Principles

1. The stop comes first: the next arrival is the first thing seen.
2. Anyone can use it on the first try: no jargon, no hidden gestures, known patterns.
3. Say where each number comes from (live vs. schedule) in words, not only color.
4. Every error says what to do next.
5. Works with one hand, in the sun, on a bad connection.

## Accessibility & Inclusion

WCAG 2.2 AA in both themes, touch targets of at least 44 px, large readable text outdoors, `aria-live` on auto-updating data, accessible names that match visible labels. Plain language suitable for older people and non-native speakers.
