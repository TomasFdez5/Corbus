import { describe, expect, it } from 'vitest';

import { parseFavorites, parseRecentStops, pushRecent, toggleFavorite } from './favorites.ts';

describe('parseFavorites', () => {
  it('reads a list of numeric stop ids in order', () => {
    expect(parseFavorites('["143","60","2021"]')).toEqual(['143', '60', '2021']);
    expect(parseFavorites('[]')).toEqual([]);
  });

  it('returns an empty list when nothing is stored', () => {
    expect(parseFavorites(null)).toEqual([]);
  });

  it('returns an empty list for broken JSON', () => {
    expect(parseFavorites('')).toEqual([]);
    expect(parseFavorites('["143"')).toEqual([]);
    expect(parseFavorites('not json')).toEqual([]);
  });

  it('returns an empty list for the wrong shape', () => {
    expect(parseFavorites('"143"')).toEqual([]);
    expect(parseFavorites('null')).toEqual([]);
    expect(parseFavorites('{"ids":["143"]}')).toEqual([]);
    expect(parseFavorites('[143]')).toEqual([]);
    expect(parseFavorites('["143",null]')).toEqual([]);
    expect(parseFavorites('["abc"]')).toEqual([]);
    expect(parseFavorites('[""]')).toEqual([]);
  });

  it('returns an empty list when ids are repeated', () => {
    expect(parseFavorites('["143","143"]')).toEqual([]);
  });
});

describe('toggleFavorite', () => {
  it('appends a new id at the end', () => {
    expect(toggleFavorite([], '143')).toEqual(['143']);
    expect(toggleFavorite(['60'], '143')).toEqual(['60', '143']);
  });

  it('removes an existing id and keeps the rest in order', () => {
    expect(toggleFavorite(['60', '143', '2021'], '143')).toEqual(['60', '2021']);
  });

  it('does not mutate its input', () => {
    const ids = ['60'];
    toggleFavorite(ids, '143');
    expect(ids).toEqual(['60']);
  });
});

describe('pushRecent / parseRecentStops', () => {
  it('puts the newest first, without repeats, up to the limit', () => {
    expect(pushRecent(['60', '143', '456'], '143')).toEqual(['143', '60', '456']);
    expect(pushRecent(['60', '143', '456'], '9')).toEqual(['9', '60', '143']);
    expect(pushRecent([], '9')).toEqual(['9']);
  });

  it('reads at most the limit and rejects anything invalid', () => {
    expect(parseRecentStops('["1","2","3","4"]')).toEqual(['1', '2', '3']);
    expect(parseRecentStops('["c2"]')).toEqual([]);
    expect(parseRecentStops(null)).toEqual([]);
  });
});
