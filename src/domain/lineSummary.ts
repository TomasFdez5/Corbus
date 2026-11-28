// What a line's printed sheet at the stops tells: its main route each way and, per kind of day,
// the first and last departure from the head of the line and how often it runs. Built from the
// whole calendar at build time, so a holiday or a one-off day does not set the norm.
import type { Schedule } from './gtfs/schema.ts';

/** Kinds of day on the sheet: 0 weekdays, 1 Saturdays, 2 Sundays and holidays. */
export type DayType = 0 | 1 | 2;
export const DAY_TYPES: readonly DayType[] = [0, 1, 2];

/** Departures of one kind of day, in seconds of the service day (past 24:00 for late ones). */
export type Frequency = {
  first: number;
  last: number;
  /** Usual gap between departures, as a range in whole minutes (seconds); 0 with one departure. */
  gapMin: number;
  gapMax: number;
};

export type LineDirectionSummary = {
  direction: 0 | 1;
  /** Index into Schedule.stopSequences of the direction's most common stop sequence. */
  sequence: number;
  /** Most common headsign of the trips on that sequence. */
  headsign: string;
  /** By DayType; null when the line does not run that way on that kind of day. */
  frequencies: (Frequency | null)[];
};

/**
 * Kind of day of a service date: weekday, Saturday or Sunday. Holidays are not told apart here:
 * taking the most common timetable of each kind leaves them out of the weekdays.
 * @param {string} date - YYYYMMDD.
 * @returns {DayType} 0 weekdays, 1 Saturday, 2 Sunday.
 */
export function dayType(date: string): DayType {
  const weekday = new Date(
    Date.UTC(Number(date.slice(0, 4)), Number(date.slice(4, 6)) - 1, Number(date.slice(6, 8))),
  ).getUTCDay();
  if (weekday === 6) return 1;
  if (weekday === 0) return 2;
  return 0;
}

/**
 * First and last departure and the usual gap between them: the middle half of the gaps (25th to
 * 75th percentile), rounded to whole minutes, so a few odd gaps at dawn or night do not count.
 * @param {readonly number[]} departures - Departure times, in any order; repeats count once.
 * @returns {Frequency | null} Null without departures.
 */
export function departureSummary(departures: readonly number[]): Frequency | null {
  const times = [...new Set(departures)].sort((a, b) => a - b);
  const first = times[0];
  const last = times.at(-1);
  if (first === undefined || last === undefined) return null;
  const gaps = times.slice(1).map((time, index) => time - (times[index] ?? time));
  gaps.sort((a, b) => a - b);
  const toMinute = (seconds: number): number => Math.round(seconds / 60) * 60;
  return {
    first,
    last,
    gapMin: gaps.length === 0 ? 0 : toMinute(quantile(gaps, 0.25)),
    gapMax: gaps.length === 0 ? 0 : toMinute(quantile(gaps, 0.75)),
  };
}

/**
 * Each route's directions, as its sheet shows them.
 * @param {Pick<Schedule, 'services' | 'stopSequences' | 'trips'>} schedule - The whole schedule.
 * @param {readonly string[]} routeIds - Routes in network order.
 * @returns {LineDirectionSummary[][]} By route index, direction 0 first; empty for a route without trips.
 */
export function summarizeLines(
  schedule: Pick<Schedule, 'services' | 'stopSequences' | 'trips'>,
  routeIds: readonly string[],
): LineDirectionSummary[][] {
  const datesByType = new Map<DayType, string[]>(DAY_TYPES.map((type) => [type, []]));
  const allDates = new Set(Object.values(schedule.services).flat());
  for (const date of [...allDates].sort()) datesByType.get(dayType(date))?.push(date);
  const servicesByDate = new Map<string, Set<string>>();
  for (const [serviceId, dates] of Object.entries(schedule.services)) {
    for (const date of dates) {
      const services = servicesByDate.get(date) ?? new Set<string>();
      services.add(serviceId);
      servicesByDate.set(date, services);
    }
  }

  const trips = Object.values(schedule.trips);
  return routeIds.map((routeId) =>
    ([0, 1] as const).flatMap((direction): LineDirectionSummary[] => {
      const own = trips.filter(
        (trip) => trip.routeId === routeId && trip.directionId === direction,
      );
      const sequence = mostCommon(own.map((trip) => trip.sequence));
      if (sequence === undefined) return [];
      const stopIds = schedule.stopSequences[sequence] ?? [];
      const head = stopIds[0];
      const headsign =
        mostCommon(own.filter((trip) => trip.sequence === sequence).map((trip) => trip.headsign)) ??
        '';
      // Each trip's departure from the head of the line, when it starts there or passes by it.
      const departures = own.flatMap((trip) => {
        const tripStops = schedule.stopSequences[trip.sequence] ?? [];
        const position = head === undefined ? -1 : tripStops.indexOf(head);
        const time = trip.times[position];
        return position >= 0 && position < tripStops.length - 1 && time !== undefined
          ? [{ serviceId: trip.serviceId, time }]
          : [];
      });
      const frequencies = DAY_TYPES.map((type) => {
        const timetables = (datesByType.get(type) ?? []).flatMap((date) => {
          const running = servicesByDate.get(date);
          const times = departures
            .filter((departure) => running?.has(departure.serviceId) === true)
            .map((departure) => departure.time)
            .sort((a, b) => a - b);
          return times.length > 0 ? [times.join(',')] : [];
        });
        const usual = mostCommon(timetables);
        return usual === undefined ? null : departureSummary(usual.split(',').map(Number));
      });
      return [{ direction, sequence, headsign, frequencies }];
    }),
  );
}

/** Below this spread (seconds) the usual gap reads as one number instead of a range. */
const GAP_SPREAD_AS_ONE = 120;

/**
 * "cada 15 min", or "cada 12 a 18 min" when the usual gap varies more than a couple of minutes.
 * @param {Pick<Frequency, 'gapMin' | 'gapMax'>} frequency - Usual gap range.
 * @returns {string} Spanish text; empty for a single departure.
 */
export function formatGap({ gapMin, gapMax }: Pick<Frequency, 'gapMin' | 'gapMax'>): string {
  if (gapMax === 0) return '';
  const minutes = (seconds: number): string => String(Math.round(seconds / 60));
  return gapMax - gapMin <= GAP_SPREAD_AS_ONE
    ? `cada ${minutes((gapMin + gapMax) / 2)} min`
    : `cada ${minutes(gapMin)} a ${minutes(gapMax)} min`;
}

/** Linear-interpolated quantile of sorted values. */
function quantile(sorted: readonly number[], q: number): number {
  const position = (sorted.length - 1) * q;
  const below = sorted[Math.floor(position)] ?? 0;
  const above = sorted[Math.ceil(position)] ?? below;
  return below + (above - below) * (position - Math.floor(position));
}

/** The most frequent value; ties go to the one seen first. Undefined for no values. */
function mostCommon<T>(values: readonly T[]): T | undefined {
  const counts = new Map<T, number>();
  let best: T | undefined;
  let bestCount = 0;
  for (const value of values) {
    const count = (counts.get(value) ?? 0) + 1;
    counts.set(value, count);
    if (count > bestCount) {
      best = value;
      bestCount = count;
    }
  }
  return best;
}
