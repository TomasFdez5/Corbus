import { readFileSync } from 'node:fs';
import { parse } from 'protobufjs';
import { describe, expect, it } from 'vitest';

import { decodeAlerts } from './alerts.ts';
import gtfsRealtimeProto from './gtfs-realtime.proto?raw';

// Real alert feed downloaded on 2026-11-21 at 12:19 (Saturday).
const SAMPLE = readFileSync(new URL('../../tests/fixtures/gtfs-rt/alert.pb', import.meta.url));

const encode = (entity: object[]): Uint8Array => {
  const FeedMessage = parse(gtfsRealtimeProto).root.lookupType('transit_realtime.FeedMessage');
  return FeedMessage.encode(
    FeedMessage.fromObject({ header: { gtfsRealtimeVersion: '2.0' }, entity }),
  ).finish();
};

const text = (...translation: { text: string; language?: string }[]) => ({ translation });

describe('decodeAlerts', () => {
  const alerts = decodeAlerts(SAMPLE);

  it('decodes every alert in the sample, duplicates included', () => {
    expect(alerts).toHaveLength(15);
    expect(alerts[0]).toEqual({
      title: 'Desvío línea 08',
      text: 'Línea 08 desviada entre las paradas Huerta de la Marquesa y Olivos Borrachos',
      url: 'https://aucorsa.es/',
      stopIds: ['319'],
      routeIds: ['8'],
    });
    expect(alerts.filter((a) => a.stopIds.includes('319'))).toHaveLength(7);
  });

  it('prefers the Spanish translation and falls back to the first one', () => {
    const [alert] = decodeAlerts(
      encode([
        {
          id: '1',
          alert: {
            informedEntity: [{ routeId: '8' }],
            headerText: text(
              { text: 'Detour', language: 'en' },
              { text: 'Desvío', language: 'es' },
            ),
            descriptionText: text({ text: 'Only English', language: 'en' }),
          },
        },
      ]),
    );
    expect(alert).toEqual({
      title: 'Desvío',
      text: 'Only English',
      url: null,
      stopIds: [],
      routeIds: ['8'],
    });
  });

  it('drops alerts without a title or affected entities, and non-http urls', () => {
    const decoded = decodeAlerts(
      encode([
        { id: '1', alert: { informedEntity: [{ routeId: '8' }] } },
        {
          id: '2',
          alert: { informedEntity: [{ agencyId: 'A' }], headerText: text({ text: 'X' }) },
        },
        {
          id: '3',
          alert: {
            informedEntity: [{ stopId: '319' }, { stopId: '319' }],
            headerText: text({ text: 'Aviso' }),
            url: text({ text: 'javascript:alert(1)' }),
          },
        },
      ]),
    );
    expect(decoded).toEqual([
      { title: 'Aviso', text: '', url: null, stopIds: ['319'], routeIds: [] },
    ]);
  });

  it('rejects bytes that are not a feed', () => {
    expect(() => decodeAlerts(new Uint8Array([0xff, 0xff, 0xff]))).toThrow();
  });
});
