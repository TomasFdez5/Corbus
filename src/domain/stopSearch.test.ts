import { describe, expect, it } from 'vitest';

import { isSearchableQuery, normalizeText, searchStops } from './stopSearch.ts';

const stops = [
  { id: '1', name: 'Avda. Brillante (A. Núñez)' },
  { id: '2', name: 'Avda. Brillante (A. Núñez) D.C.' },
  { id: '5', name: 'Torreina' },
  { id: '14', name: 'Plaza De Colón' },
  { id: '60', name: 'Terminal De Colón' },
  { id: '61', name: 'Terminal De Colón' },
  { id: '143', name: 'Hospital Reina Sofía' },
  { id: '144', name: 'Hospital Reina Sofía' },
  { id: '1430', name: 'Glorieta Sofía' },
  { id: '2021', name: 'Hospital Reina Sofia' },
  { id: '800', name: 'Colón Norte' },
];

const ids = (query: string, limit?: number): string[] =>
  searchStops(stops, query, limit).map((stop) => stop.id);

describe('normalizeText', () => {
  it('lowercases and removes accents and ñ tildes', () => {
    expect(normalizeText('Hospital Reina SOFÍA')).toBe('hospital reina sofia');
    expect(normalizeText('Núñez')).toBe('nunez');
  });

  it('joins dotted abbreviations and drops other punctuation', () => {
    expect(normalizeText('Avda. Brillante (A. Núñez) D.C.')).toBe('avda brillante a nunez dc');
    expect(normalizeText('Fátima - Tendillas')).toBe('fatima tendillas');
  });

  it('collapses and trims whitespace', () => {
    expect(normalizeText('  reina   sofia ')).toBe('reina sofia');
  });
});

describe('isSearchableQuery', () => {
  it('accepts any number and text of two or more characters', () => {
    expect(isSearchableQuery('1')).toBe(true);
    expect(isSearchableQuery('co')).toBe(true);
  });

  it('rejects empty and single-character text', () => {
    expect(isSearchableQuery('')).toBe(false);
    expect(isSearchableQuery('  ')).toBe(false);
    expect(isSearchableQuery('c')).toBe(false);
    expect(isSearchableQuery('.')).toBe(false);
  });
});

describe('searchStops', () => {
  it('puts the exact stop number first, then prefixes in numeric order', () => {
    expect(ids('143')).toEqual(['143', '1430']);
    expect(ids('14')).toEqual(['14', '143', '144', '1430']);
    expect(ids('1')).toEqual(['1', '14', '143', '144', '1430']);
  });

  it('ignores case and accents', () => {
    expect(ids('reina sofia')).toEqual(['143', '144', '2021']);
    expect(ids('REINA SOFÍA')).toEqual(['143', '144', '2021']);
  });

  it('matches every word in any order', () => {
    expect(ids('sofia hospital')).toEqual(['143', '144', '2021']);
    expect(ids('hospital colon')).toEqual([]);
  });

  it('matches "D.C." written with or without dots', () => {
    expect(ids('brillante d.c.')).toEqual(['2']);
    expect(ids('brillante dc')).toEqual(['2']);
  });

  it('ranks names starting with the query, then word starts, then the rest', () => {
    // "colon" starts 800's name, starts a word in 14/60/61, and nowhere else matches.
    expect(ids('colon')).toEqual(['800', '14', '60', '61']);
    // "reina" starts a word in 143/144/2021 but only sits inside "Torreina", despite its lower number.
    expect(ids('reina')).toEqual(['143', '144', '2021', '5']);
  });

  it('keeps repeated names apart by stop number', () => {
    expect(searchStops(stops, 'terminal de colon')).toEqual([
      { id: '60', name: 'Terminal De Colón' },
      { id: '61', name: 'Terminal De Colón' },
    ]);
  });

  it('returns nothing for unsearchable queries', () => {
    expect(ids('')).toEqual([]);
    expect(ids('c')).toEqual([]);
  });

  it('caps the number of results', () => {
    expect(ids('1', 2)).toEqual(['1', '14']);
    const many = Array.from({ length: 20 }, (_, index) => ({
      id: String(index + 1),
      name: 'Parada',
    }));
    expect(searchStops(many, 'parada')).toHaveLength(8);
  });
});
