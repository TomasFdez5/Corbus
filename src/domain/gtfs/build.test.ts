import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import {
  assertReferences,
  buildGtfsData,
  REQUIRED_GTFS_FILES,
  serializeGtfsData,
  type GtfsFiles,
} from './build.ts';

// Real rows from the Aucorsa feed: lines 02 (trip past 24:00), C2 (both directions) and 49 (one direction).
const FIXTURE_DIR = new URL('../../../tests/fixtures/gtfs/', import.meta.url);
const BUILT_AT = '2026-11-21T10:00:00.000Z';
const SOURCE = { fileId: 1573, updatedAt: '2026-11-21T08:41:19.80898Z' };

function loadFixture(): GtfsFiles {
  const read = (name: (typeof REQUIRED_GTFS_FILES)[number]): Uint8Array =>
    readFileSync(new URL(name, FIXTURE_DIR));
  return {
    'calendar.txt': read('calendar.txt'),
    'calendar_dates.txt': read('calendar_dates.txt'),
    'feed_info.txt': read('feed_info.txt'),
    'routes.txt': read('routes.txt'),
    'shapes.txt': read('shapes.txt'),
    'stops.txt': read('stops.txt'),
    'stop_times.txt': read('stop_times.txt'),
    'trips.txt': read('trips.txt'),
  };
}

describe('buildGtfsData', () => {
  const data = buildGtfsData(loadFixture(), SOURCE, BUILT_AT);

  it('builds meta from feed_info and calendar_dates', () => {
    expect(data.meta).toEqual({
      feedVersion: '2026.11',
      sourceFileId: 1573,
      sourceUpdatedAt: '2026-11-21T08:41:19.80898Z',
      serviceStart: '2026-11-21',
      serviceEnd: '2026-11-28',
      builtAt: BUILT_AT,
    });
  });

  it('builds routes sorted by short name with clean names and computed colors', () => {
    expect(data.routes).toEqual([
      {
        id: '2',
        slug: '02',
        shortName: '02',
        longName: 'Fátima - Ciudad Sanitaria',
        color: '#DF0B18',
        textColor: '#FFFFFF',
      },
      {
        id: '49',
        slug: '49',
        shortName: '49',
        longName: 'Rfzo. Calasancio',
        color: '#000000',
        textColor: '#FFFFFF',
      },
      {
        id: '18',
        slug: 'c2',
        shortName: 'C2',
        longName: 'Tendillas - S. Lorenzo - Tendillas',
        color: '#F09271',
        textColor: '#000000',
      },
    ]);
  });

  it('builds one pattern per direction, including single-direction routes', () => {
    expect(data.patterns.map((p) => `${p.routeId}/${String(p.directionId)} ${p.headsign}`)).toEqual(
      ['2/1 Fátima', '49/0 Ronda De Tejares', '18/0 Padres De Gracia', '18/1 Tendillas'],
    );
    // The line 02 trip runs past midnight (24:01) and is still part of its pattern.
    expect(data.patterns[0]?.stopIds.at(-1)).toBe('105');
  });

  it('links each pattern to its shape and keeps only the shapes in use', () => {
    expect(data.patterns.map((p) => p.shapeId)).toEqual(['22', '4901', '183', '184']);
    // Shape 21 exists in shapes.txt but no pattern uses it.
    expect(Object.keys(data.shapes)).toEqual(['22', '183', '184', '4901']);
    expect(data.shapes['183']).toEqual([
      [-4.77878, 37.88452],
      [-4.77876, 37.88452],
      [-4.77875, 37.88452],
    ]);
  });

  it('places the stops of each trip on its shape, one path per sequence and shape', () => {
    // Sorted by stop sequence. The fixture shapes keep only 3 points, so most stops land on the last.
    expect(data.paths.map((p) => p.shapeId)).toEqual(['4901', '22', '183', '184']);
    for (const path of data.paths) {
      const stopIds = data.schedule.stopSequences[path.sequence] ?? [];
      expect(path.stopDistances).toHaveLength(stopIds.length);
      expect(path.stopDistances).toEqual([...path.stopDistances].sort((a, b) => a - b));
    }
  });

  it('lists the routes serving each stop in short-name order', () => {
    const stop = data.stops.find((s) => s.id === '105');
    expect(stop?.routeIds).toContain('2');
    for (const s of data.stops) {
      const order = s.routeIds.map((id) => data.routes.findIndex((r) => r.id === id));
      expect(order).toEqual([...order].sort((a, b) => a - b));
    }
  });

  it('sorts stops by numeric id', () => {
    const ids = data.stops.map((s) => Number(s.id));
    expect(ids).toEqual([...ids].sort((a, b) => a - b));
  });

  it('is deterministic', () => {
    const again = buildGtfsData(loadFixture(), SOURCE, BUILT_AT);
    expect(serializeGtfsData(again)).toEqual(serializeGtfsData(data));
  });

  it('fails if calendar.txt starts having rows', () => {
    const files = loadFixture();
    files['calendar.txt'] =
      'service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\nS,1,1,1,1,1,0,0,20261121,20261231\n';
    expect(() => buildGtfsData(files, SOURCE, BUILT_AT)).toThrow(/calendar\.txt now has rows/);
  });

  it('fails on an invalid stop time', () => {
    const files = loadFixture();
    files['stop_times.txt'] =
      'trip_id,arrival_time,departure_time,stop_id,stop_sequence\nAU00100060_00203003C_29,7:5,07:05:00,105,1\n';
    expect(() => buildGtfsData(files, SOURCE, BUILT_AT)).toThrow(/Invalid GTFS time/);
  });
});

describe('assertReferences', () => {
  const route = {
    id: '1',
    slug: '01',
    shortName: '01',
    longName: 'A - B',
    color: '#000000',
    textColor: '#FFFFFF' as const,
  };
  const stop = { id: '1', name: 'A', lat: 37.9, lon: -4.8, routeIds: ['1'] };
  const pattern = {
    routeId: '1',
    directionId: 0 as const,
    headsign: 'B',
    stopIds: ['1', '1'],
    shapeId: 'S1',
  };

  it('rejects references to unknown stops or routes', () => {
    expect(() => {
      assertReferences({
        routes: [route],
        stops: [stop],
        patterns: [{ ...pattern, stopIds: ['1', '9'] }],
        shapes: {},
      });
    }).toThrow(/references stop 9/);
    expect(() => {
      assertReferences({
        routes: [route],
        stops: [{ ...stop, routeIds: ['7'] }],
        patterns: [],
        shapes: {},
      });
    }).toThrow(/references route 7/);
  });

  it('rejects patterns pointing to a missing shape', () => {
    expect(() => {
      assertReferences({ routes: [route], stops: [stop], patterns: [pattern], shapes: {} });
    }).toThrow(/references shape S1/);
  });

  it('rejects duplicate slugs', () => {
    expect(() => {
      assertReferences({
        routes: [route, { ...route, id: '2' }],
        stops: [],
        patterns: [],
        shapes: {},
      });
    }).toThrow(/Duplicate route slug/);
  });
});

describe('serializeGtfsData', () => {
  it('writes one array record per line and pretty meta', () => {
    const files = serializeGtfsData(buildGtfsData(loadFixture(), SOURCE, BUILT_AT));
    expect(files['routes.json'].split('\n')).toHaveLength(3 + 3);
    expect(files['meta.json']).toMatch(/^\{\n {2}"feedVersion"/);
    expect(JSON.parse(files['stops.json'])).toBeInstanceOf(Array);
    expect(files['shapes.json'].split('\n')).toHaveLength(4 + 3);
  });
});
