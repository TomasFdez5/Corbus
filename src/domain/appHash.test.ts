import { describe, expect, it } from 'vitest';

import { EMPTY_HASH, formatHash, openingView, parseHash } from './appHash.ts';

describe('parseHash', () => {
  it('reads line, stop, trip and view', () => {
    expect(parseHash('#l=C2&p=143&b=AU00100029_01801001D_12&v=Mapa')).toEqual({
      line: 'c2',
      stop: '143',
      trip: 'AU00100029_01801001D_12',
      view: 'mapa',
    });
  });

  it('ignores empty and malformed values', () => {
    expect(parseHash('')).toEqual(EMPTY_HASH);
    expect(parseHash('#l=<x>&p=&b=%20&v=ajustes')).toEqual(EMPTY_HASH);
    expect(parseHash('#l=').line).toBeNull();
  });

  it('ignores old links with several lines', () => {
    expect(parseHash('#l=02,c2&p=143')).toEqual({ ...EMPTY_HASH, stop: '143' });
  });

  it('keeps old links without a view working', () => {
    expect(parseHash('#p=456').view).toBeNull();
  });

  it('reads the lines view', () => {
    expect(parseHash('#l=c2&v=lineas')).toEqual({ ...EMPTY_HASH, line: 'c2', view: 'lineas' });
  });
});

describe('openingView', () => {
  const open = (hash: string) => openingView(parseHash(hash));

  it('opens a followed bus on the map', () => {
    expect(open('#b=AU1')).toBe('mapa');
    expect(open('#b=AU1&v=ir')).toBe('mapa');
  });

  it('opens old line links, with or without the map, on the lines', () => {
    expect(open('#l=c2')).toBe('lineas');
    expect(open('#l=c2&v=mapa')).toBe('lineas');
  });

  it('keeps every other view', () => {
    expect(open('')).toBeNull();
    expect(open('#p=456')).toBeNull();
    expect(open('#v=mapa')).toBe('mapa');
    expect(open('#p=456&v=mapa')).toBe('mapa');
    expect(open('#v=ir')).toBe('ir');
    expect(open('#l=c2&v=lineas')).toBe('lineas');
  });
});

describe('formatHash', () => {
  it('round-trips through parseHash', () => {
    const state = { line: 'c2', stop: '143', trip: 'AU 1', view: 'ir' as const };
    expect(formatHash(state)).toBe('#l=c2&p=143&b=AU%201&v=ir');
    expect(parseHash(formatHash(state))).toEqual(state);
  });

  it('is empty when there is nothing to keep', () => {
    expect(formatHash(EMPTY_HASH)).toBe('');
  });
});
