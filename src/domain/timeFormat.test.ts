import { describe, expect, it } from 'vitest';

import { formatDelay, formatMinutes, formatServiceTime, formatTime } from './timeFormat.ts';

// 2026-11-21 13:06:12 in Madrid (UTC+1).
const NOW = Date.UTC(2026, 10, 21, 12, 6, 12) / 1000;

describe('formatTime', () => {
  it('uses Madrid time with a 24-hour clock', () => {
    expect(formatTime(NOW)).toBe('13:06');
  });
});

describe('formatDelay', () => {
  it('treats under 90 s as on time and names the direction otherwise', () => {
    expect(formatDelay(60)).toBe('A su hora');
    expect(formatDelay(-80)).toBe('A su hora');
    expect(formatDelay(185)).toBe('3 min de retraso');
    expect(formatDelay(-125)).toBe('2 min adelantado');
  });
});

describe('formatMinutes', () => {
  it('rounds to whole minutes, at least one', () => {
    expect(formatMinutes(10)).toBe('1 min');
    expect(formatMinutes(400)).toBe('7 min');
  });
});

describe('formatServiceTime', () => {
  it('formats service-day seconds as a clock, wrapping past midnight', () => {
    expect(formatServiceTime(6 * 3600)).toBe('06:00');
    expect(formatServiceTime(22 * 3600 + 55 * 60 + 30)).toBe('22:55');
    expect(formatServiceTime(24 * 3600 + 15 * 60)).toBe('00:15');
  });
});
