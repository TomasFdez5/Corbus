import { readFileSync } from 'node:fs';
import { parse } from 'protobufjs';
import { describe, expect, it } from 'vitest';

import gtfsRealtimeProto from './gtfs-realtime.proto?raw';
import { decodeTripUpdates } from './tripUpdates.ts';

// Real tripupdate feed downloaded on 2026-11-21 at 11:32 (Saturday).
const SAMPLE = readFileSync(new URL('../../tests/fixtures/gtfs-rt/tripupdate.pb', import.meta.url));

describe('decodeTripUpdates', () => {
  const updates = decodeTripUpdates(SAMPLE);

  it('decodes every trip update in the sample', () => {
    expect(updates).toHaveLength(113);
    expect(updates[0]).toEqual({
      tripId: 'AU00100029_01801001D_9',
      startDate: '20261121',
      stopTimeUpdates: [
        { stopSequence: 8, time: 1795256713, skipped: true },
        { stopSequence: 9, time: null, skipped: true },
        { stopSequence: 10, time: null, skipped: true },
        { stopSequence: 11, time: 1795256953, skipped: true },
        { stopSequence: 12, time: 1795257076, skipped: true },
        { stopSequence: 13, time: 1795257188, skipped: false },
      ],
    });
  });

  it('keeps every trip id and stop update with a time', () => {
    expect(new Set(updates.map((u) => u.tripId)).size).toBe(113);
    const stopTimes = updates.flatMap((u) => u.stopTimeUpdates);
    expect(stopTimes).toHaveLength(720);
    expect(stopTimes.filter((s) => s.time !== null)).toHaveLength(716);
    expect(stopTimes.filter((s) => s.skipped)).toHaveLength(59);
  });

  it('sorts stop updates, takes the departure when there is no arrival and drops unmatched entries', () => {
    const FeedMessage = parse(gtfsRealtimeProto).root.lookupType('transit_realtime.FeedMessage');
    const bytes = FeedMessage.encode(
      FeedMessage.fromObject({
        header: { gtfsRealtimeVersion: '2.0', timestamp: 1795257146 },
        entity: [
          {
            id: '1',
            tripUpdate: {
              trip: { tripId: 'T1' },
              stopTimeUpdate: [
                { stopSequence: 5, arrival: { time: 1795257300 } },
                { stopSequence: 3, departure: { time: 1795257200 } },
                { arrival: { time: 1795257400 } },
              ],
            },
          },
          { id: '2', tripUpdate: { trip: { routeId: '18' } } },
          { id: '3', vehicle: { trip: { tripId: 'T2' } } },
        ],
      }),
    ).finish();
    expect(decodeTripUpdates(bytes)).toEqual([
      {
        tripId: 'T1',
        startDate: null,
        stopTimeUpdates: [
          { stopSequence: 3, time: 1795257200, skipped: false },
          { stopSequence: 5, time: 1795257300, skipped: false },
        ],
      },
    ]);
  });

  it('rejects bytes that are not a feed', () => {
    expect(() => decodeTripUpdates(new Uint8Array([0xff, 0xff, 0xff]))).toThrow();
  });
});
