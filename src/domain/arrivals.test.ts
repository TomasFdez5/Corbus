import { describe, expect, it } from 'vitest';

import {
  ARRIVALS_WINDOW_AHEAD_SECONDS,
  ARRIVALS_WINDOW_PAST_SECONDS,
  getStopArrivals,
  MAX_ARRIVALS,
  MAX_EARLY_SECONDS,
  type TripUpdate,
} from './arrivals.ts';
import type { Schedule, ScheduledTrip } from './gtfs/schema.ts';
import { serviceDayStart } from './serviceTime.ts';
import type { VehiclePosition } from './vehicles.ts';

const TZ = 'Europe/Madrid';
const YESTERDAY = '20261120';
const TODAY = '20261121';
const TOMORROW = '20261122';
const todayStart = serviceDayStart(TODAY, TZ);
const hm = (hours: number, minutes: number): number => hours * 3600 + minutes * 60;
/** Epoch of a time on today's service day. */
const at = (hours: number, minutes: number): number => todayStart + hm(hours, minutes);

const trip = (overrides: Partial<ScheduledTrip>): ScheduledTrip => ({
  routeId: 'R1',
  serviceId: 'TODAY',
  directionId: 0,
  headsign: 'D',
  sequence: 0,
  shapeId: null,
  times: [hm(8, 0), hm(8, 10), hm(8, 20), hm(8, 30)],
  ...overrides,
});

const schedule: Schedule = {
  services: {
    OTHER: ['20261125'],
    TODAY: [TODAY],
    TOMORROW: [TOMORROW],
    YESTERDAY: [YESTERDAY],
  },
  stopSequences: [
    ['A', 'B', 'C', 'D'],
    ['L', 'B', 'L', 'E'],
  ],
  trips: {
    T1: trip({}),
    OFF: trip({ serviceId: 'OTHER' }),
    LOOP: trip({
      routeId: 'R2',
      headsign: 'E',
      sequence: 1,
      times: [hm(8, 0), hm(8, 5), hm(8, 15), hm(8, 20)],
    }),
    NIGHT: trip({
      routeId: 'R3',
      serviceId: 'YESTERDAY',
      times: [hm(23, 50), hm(24, 10), hm(24, 20), hm(24, 30)],
    }),
    EARLY: trip({
      routeId: 'R3',
      serviceId: 'TOMORROW',
      times: [hm(0, 0), hm(0, 10), hm(0, 20), hm(0, 30)],
    }),
  },
};

const arrivals = (
  stopId: string,
  now: number,
  tripUpdates: TripUpdate[] | null = [],
  vehicles: VehiclePosition[] | null = null,
) => getStopArrivals({ stopId, now, schedule, tripUpdates, vehicles, timeZone: TZ });

const update = (
  tripId: string,
  stopTimeUpdates: TripUpdate['stopTimeUpdates'],
  startDate: string | null = TODAY,
): TripUpdate => ({ tripId, startDate, stopTimeUpdates });

const live = (stopSequence: number, time: number, skipped = false) => ({
  stopSequence,
  time,
  skipped,
});

const ofTrip = (list: ReturnType<typeof arrivals>, tripId: string) =>
  list.filter((arrival) => arrival.tripId === tripId);

describe('getStopArrivals', () => {
  it('uses the schedule for trips without a prediction, only on days their service runs', () => {
    expect(arrivals('B', at(8, 0))).toEqual([
      {
        tripId: 'LOOP',
        routeId: 'R2',
        headsign: 'E',
        arrivalTime: at(8, 5),
        source: 'scheduled',
        delaySeconds: null,
        occupancy: null,
      },
      {
        tripId: 'T1',
        routeId: 'R1',
        headsign: 'D',
        arrivalTime: at(8, 10),
        source: 'scheduled',
        delaySeconds: null,
        occupancy: null,
      },
    ]);
  });

  it('counts each visit when a trip passes the stop twice', () => {
    expect(arrivals('L', at(7, 55)).map((a) => a.arrivalTime)).toEqual([at(8, 0), at(8, 15)]);
  });

  it("excludes the trip's last stop", () => {
    expect(arrivals('D', at(8, 25))).toEqual([]);
    expect(arrivals('E', at(8, 15))).toEqual([]);
  });

  it('uses the prediction for the stop when the update lists it', () => {
    const [arrival] = ofTrip(arrivals('B', at(8, 0), [update('T1', [live(2, at(8, 12))])]), 'T1');
    expect(arrival).toMatchObject({ arrivalTime: at(8, 12), source: 'live', delaySeconds: 120 });
  });

  it('propagates the delay of the last listed stop to later stops', () => {
    const [arrival] = arrivals('C', at(8, 0), [update('T1', [live(2, at(8, 12))])]);
    expect(arrival).toMatchObject({ arrivalTime: at(8, 22), source: 'live', delaySeconds: 120 });
  });

  it('propagates the delay of the closest earlier stop across gaps in the update', () => {
    const tripUpdates = [update('T1', [live(1, at(8, 1)), live(3, at(8, 25))])];
    const [arrival] = ofTrip(arrivals('B', at(8, 0), tripUpdates), 'T1');
    expect(arrival).toMatchObject({ arrivalTime: at(8, 11), source: 'live', delaySeconds: 60 });
  });

  it('drops stops before the first listed one: the bus has passed them', () => {
    expect(ofTrip(arrivals('B', at(8, 0), [update('T1', [live(3, at(8, 21))])]), 'T1')).toEqual([]);
  });

  it('hides skipped stops and does not propagate their times', () => {
    const tripUpdates = [update('T1', [live(2, at(8, 30), true)])];
    expect(ofTrip(arrivals('B', at(8, 0), tripUpdates), 'T1')).toEqual([]);
    expect(arrivals('C', at(8, 0), tripUpdates)).toMatchObject([
      { tripId: 'T1', arrivalTime: at(8, 20), source: 'scheduled' },
    ]);
  });

  it('falls back to the schedule when a prediction is too early to be true', () => {
    const early = at(8, 10) - MAX_EARLY_SECONDS - 1;
    const [tooEarly] = ofTrip(arrivals('B', at(7, 50), [update('T1', [live(2, early)])]), 'T1');
    expect(tooEarly).toMatchObject({ arrivalTime: at(8, 10), source: 'scheduled' });

    const limit = at(8, 10) - MAX_EARLY_SECONDS;
    const [accepted] = ofTrip(arrivals('B', at(7, 50), [update('T1', [live(2, limit)])]), 'T1');
    expect(accepted).toMatchObject({ arrivalTime: limit, source: 'live' });
  });

  it('ignores updates for unknown trips and sequences outside the trip', () => {
    const tripUpdates = [update('NOPE', [live(1, at(8, 2))]), update('T1', [live(9, at(8, 12))])];
    expect(arrivals('B', at(8, 0), tripUpdates)).toEqual(arrivals('B', at(8, 0)));
  });

  it('keeps arrivals between now − 30 s and now + 60 min', () => {
    expect(ofTrip(arrivals('B', at(8, 10) + ARRIVALS_WINDOW_PAST_SECONDS), 'T1')).toHaveLength(1);
    expect(ofTrip(arrivals('B', at(8, 10) + ARRIVALS_WINDOW_PAST_SECONDS + 1), 'T1')).toEqual([]);
    expect(ofTrip(arrivals('B', at(8, 10) - ARRIVALS_WINDOW_AHEAD_SECONDS), 'T1')).toHaveLength(1);
    expect(ofTrip(arrivals('B', at(8, 10) - ARRIVALS_WINDOW_AHEAD_SECONDS - 1), 'T1')).toEqual([]);
  });

  it('returns at most MAX_ARRIVALS, sorted by time', () => {
    const trips = Object.fromEntries(
      Array.from({ length: MAX_ARRIVALS + 5 }, (_, index) => [
        `T${String(index).padStart(2, '0')}`,
        // Reverse order so sorting is actually exercised.
        trip({ times: [0, hm(9, 30 - index), hm(10, 0), hm(10, 10)] }),
      ]),
    );
    const result = getStopArrivals({
      stopId: 'B',
      now: at(9, 0),
      schedule: { ...schedule, trips },
      tripUpdates: [],
      vehicles: null,
      timeZone: TZ,
    });
    expect(result).toHaveLength(MAX_ARRIVALS);
    expect(result.map((a) => a.arrivalTime)).toEqual(
      Array.from({ length: MAX_ARRIVALS }, (_, index) => at(9, 16 + index)),
    );
  });

  describe('with vehicle positions', () => {
    const vehicle = (
      tripId: string,
      occupancy: VehiclePosition['occupancy'] = null,
    ): VehiclePosition => ({
      vehicleId: null,
      plate: null,
      tripId,
      routeId: null,
      lat: 0,
      lon: 0,
      timestamp: 0,
      speed: null,
      occupancy,
    });

    it('takes the occupancy of the bus running the trip', () => {
      const result = arrivals('B', at(8, 0), [], [vehicle('T1', 'few-seats')]);
      expect(ofTrip(result, 'T1')).toMatchObject([{ source: 'scheduled', occupancy: 'few-seats' }]);
      expect(ofTrip(result, 'LOOP')).toMatchObject([{ occupancy: null }]);
    });

    it('marks a scheduled trip unconfirmed once it should have left and no bus reports it', () => {
      expect(ofTrip(arrivals('B', at(7, 59), [], []), 'T1')).toMatchObject([
        { source: 'scheduled' },
      ]);
      expect(ofTrip(arrivals('B', at(8, 0), [], []), 'T1')).toMatchObject([
        { source: 'unconfirmed', occupancy: null },
      ]);
      expect(ofTrip(arrivals('B', at(8, 0), [], [vehicle('T1')]), 'T1')).toMatchObject([
        { source: 'scheduled' },
      ]);
    });

    it('claims nothing when the vehicle feed is unavailable', () => {
      expect(ofTrip(arrivals('B', at(8, 5), [], null), 'T1')).toMatchObject([
        { source: 'scheduled', occupancy: null },
      ]);
    });

    it('marks nothing unconfirmed when the tripupdate feed is unavailable, but keeps occupancy', () => {
      expect(ofTrip(arrivals('B', at(8, 5), null, []), 'T1')).toMatchObject([
        { source: 'scheduled' },
      ]);
      expect(
        ofTrip(arrivals('B', at(8, 5), null, [vehicle('T1', 'standing')]), 'T1'),
      ).toMatchObject([{ source: 'scheduled', occupancy: 'standing' }]);
    });

    it('never marks a trip with a prediction unconfirmed', () => {
      const tripUpdates = [update('T1', [live(2, at(8, 12))])];
      expect(ofTrip(arrivals('B', at(8, 5), tripUpdates, []), 'T1')).toMatchObject([
        { source: 'live' },
      ]);
    });
  });

  describe('around midnight', () => {
    it("includes yesterday's trips past 24:00", () => {
      expect(arrivals('B', at(0, 5))).toMatchObject([
        { tripId: 'NIGHT', arrivalTime: at(0, 10), source: 'scheduled' },
      ]);
    });

    it("matches a live update to yesterday's service day by its start date", () => {
      const tripUpdates = [update('NIGHT', [live(2, at(0, 12))], YESTERDAY)];
      expect(arrivals('B', at(0, 5), tripUpdates)).toMatchObject([
        { tripId: 'NIGHT', arrivalTime: at(0, 12), source: 'live', delaySeconds: 120 },
      ]);
    });

    it('picks the closest service day when the update has no start date', () => {
      const tripUpdates = [update('NIGHT', [live(2, at(0, 12))], null)];
      expect(arrivals('B', at(0, 5), tripUpdates)).toMatchObject([
        { tripId: 'NIGHT', source: 'live', delaySeconds: 120 },
      ]);
    });

    it('ignores an update whose start date is not a running day', () => {
      const tripUpdates = [update('NIGHT', [live(2, at(0, 12))], TODAY)];
      expect(arrivals('B', at(0, 5), tripUpdates)).toMatchObject([
        { tripId: 'NIGHT', source: 'scheduled' },
      ]);
    });

    it("includes tomorrow's early trips late in the evening", () => {
      const tomorrowStart = serviceDayStart(TOMORROW, TZ);
      expect(arrivals('B', at(23, 55))).toMatchObject([
        { tripId: 'EARLY', arrivalTime: tomorrowStart + hm(0, 10), source: 'scheduled' },
      ]);
    });
  });
});
