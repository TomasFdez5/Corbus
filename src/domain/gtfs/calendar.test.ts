import { describe, expect, it } from 'vitest';

import { servicePeriod } from './calendar.ts';
import type { CalendarDateRow } from './schema.ts';

const row = (date: string, exceptionType: '1' | '2' = '1'): CalendarDateRow => ({
  service_id: 'S',
  date,
  exception_type: exceptionType,
});

describe('servicePeriod', () => {
  it('returns the first and last added service day as ISO dates', () => {
    expect(servicePeriod([row('20261125'), row('20261120'), row('20261130')])).toEqual({
      start: '2026-11-20',
      end: '2026-11-30',
    });
  });

  it('ignores removed dates', () => {
    expect(servicePeriod([row('20261121'), row('20261201', '2')])).toEqual({
      start: '2026-11-21',
      end: '2026-11-21',
    });
  });

  it('fails without service dates', () => {
    expect(() => servicePeriod([])).toThrow(/no service dates/);
    expect(() => servicePeriod([row('20261121', '2')])).toThrow(/no service dates/);
  });
});
