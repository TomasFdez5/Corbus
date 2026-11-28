import { describe, expect, it } from 'vitest';

import { getLineAlerts, getStopAlerts, riderAlerts, type Alert, type LineAlert } from './alerts.ts';

const alert = (overrides: Partial<Alert>): Alert => ({
  title: 'Desvío línea 08',
  text: 'Línea 08 desviada',
  url: 'https://aucorsa.es/',
  stopIds: ['319'],
  routeIds: ['8'],
  ...overrides,
});

const stopAlert = ({ title, text, url }: Alert) => ({ title, text, url });

describe('getStopAlerts', () => {
  it('includes alerts naming the stop, whatever their route', () => {
    const other = alert({ title: 'Desvío línea O1', routeIds: ['52'] });
    expect(getStopAlerts([other], '319', ['8'])).toEqual([stopAlert(other)]);
  });

  it('excludes alerts for other stops, even on a line that serves this one', () => {
    expect(getStopAlerts([alert({ stopIds: ['162'] })], '319', ['8'])).toEqual([]);
  });

  it('includes route-wide alerts only for lines serving the stop', () => {
    const routeWide = alert({ stopIds: [] });
    expect(getStopAlerts([routeWide], '143', ['2', '8'])).toEqual([stopAlert(routeWide)]);
    expect(getStopAlerts([routeWide], '143', ['2'])).toEqual([]);
  });

  it('deduplicates by title, text and url ignoring case and spacing', () => {
    const first = alert({});
    const copies = [
      first,
      alert({}),
      alert({ title: ' desvío  LÍNEA 08 ', text: 'Línea 08\ndesviada' }),
      alert({ url: null }),
    ];
    expect(getStopAlerts(copies, '319', [])).toEqual([
      stopAlert(first),
      { ...stopAlert(first), url: null },
    ]);
  });

  it('sorts by title', () => {
    const o1 = alert({ title: 'Desvío línea O1' });
    const l08 = alert({});
    expect(getStopAlerts([o1, l08], '319', []).map((a) => a.title)).toEqual([
      'Desvío línea 08',
      'Desvío línea O1',
    ]);
  });

  it('returns nothing for an empty feed', () => {
    expect(getStopAlerts([], '319', ['8'])).toEqual([]);
  });
});

describe('getLineAlerts', () => {
  it('returns a detour once, with the lines of all its copies merged', () => {
    const detour = alert({});
    const atOtherStop = alert({ stopIds: ['162'], routeIds: ['8', '52'] });
    expect(getLineAlerts([detour, atOtherStop, alert({})])).toEqual([
      { ...stopAlert(detour), routeIds: ['52', '8'] },
    ]);
  });

  it('skips alerts without lines and returns nothing for an empty feed', () => {
    expect(getLineAlerts([alert({ routeIds: [] })])).toEqual([]);
    expect(getLineAlerts([])).toEqual([]);
  });
});

describe('riderAlerts', () => {
  const line = (title: string, routeIds: string[]): LineAlert => ({
    title,
    text: '',
    url: null,
    routeIds,
  });
  const stops = [
    { name: 'Tendillas', routeIds: ['3'] },
    { name: 'Colón', routeIds: ['5', '12'] },
  ];

  it('keeps alerts on a line of a saved stop, naming the first stop touched', () => {
    expect(
      riderAlerts([line('A', ['12']), line('B', ['7']), line('C', ['3', '5'])], stops),
    ).toEqual([
      { ...line('A', ['12']), stopName: 'Colón' },
      { ...line('C', ['3', '5']), stopName: 'Tendillas' },
    ]);
  });

  it('returns nothing when no saved stop is affected', () => {
    expect(riderAlerts([line('A', ['1'])], stops)).toEqual([]);
  });
});
