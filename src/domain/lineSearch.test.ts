import { describe, expect, it } from 'vitest';

import { isLineCode, searchLines } from './lineSearch.ts';

const lines = [
  { shortName: '02', longName: 'Fátima - Ciudad Sanitaria' },
  { shortName: '12', longName: 'Polígono Guadalquivir - Tendillas' },
  { shortName: 'C2', longName: 'Tendillas - S. Lorenzo - Tendillas' },
];
const codes = (query: string) => searchLines(lines, query).map((line) => line.shortName);

describe('searchLines', () => {
  it('matches the code with or without its leading zero, and code prefixes', () => {
    expect(codes('2')).toEqual(['02']);
    expect(codes('02')).toEqual(['02']);
    expect(codes('c')).toEqual(['C2']);
    expect(codes('1')).toEqual(['12']);
  });

  it('matches names ignoring accents and case', () => {
    expect(codes('fatima')).toEqual(['02']);
    expect(codes('TENDILLAS')).toEqual(['12', 'C2']);
  });

  it('returns every line for an empty query', () => {
    expect(codes('  ')).toEqual(['02', '12', 'C2']);
  });
});

describe('isLineCode', () => {
  it('is true when the query is the code of a line, with or without its leading zero', () => {
    expect(isLineCode(lines, '2')).toBe(true);
    expect(isLineCode(lines, '02')).toBe(true);
    expect(isLineCode(lines, ' c2 ')).toBe(true);
    expect(isLineCode(lines, '12')).toBe(true);
  });

  it('is false for code prefixes, stop numbers and names', () => {
    expect(isLineCode(lines, '1')).toBe(false);
    expect(isLineCode(lines, '456')).toBe(false);
    expect(isLineCode(lines, 'fatima')).toBe(false);
    expect(isLineCode(lines, '')).toBe(false);
  });
});
