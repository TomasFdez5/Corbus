import { describe, expect, it } from 'vitest';

import {
  cleanRouteLongName,
  compareShortNames,
  lineTextColor,
  normalizeHexColor,
  routeSlug,
} from './routes.ts';

describe('cleanRouteLongName', () => {
  it.each([
    ['L01: Fátima - Tendillas', 'Fátima - Tendillas'],
    ['L18: Tendillas - S. Lorenzo - Tendillas', 'Tendillas - S. Lorenzo - Tendillas'],
    ['L-E: Colón - Alcolea - B. De Los Ángeles', 'Colón - Alcolea - B. De Los Ángeles'],
    ['L-O1: R. Arg. - Villarr. - Veredón', 'R. Arg. - Villarr. - Veredón'],
    ['Rfzo. Calasancio', 'Rfzo. Calasancio'],
  ])('%j → %j', (input, expected) => {
    expect(cleanRouteLongName(input)).toBe(expected);
  });
});

describe('normalizeHexColor', () => {
  it('adds "#" and uppercases', () => {
    expect(normalizeHexColor('166c4b')).toBe('#166C4B');
    expect(normalizeHexColor('#f09271')).toBe('#F09271');
  });

  it.each(['', 'FFF', '12345G', '#1234567'])('rejects %j', (value) => {
    expect(() => normalizeHexColor(value)).toThrow(/Invalid hex color/);
  });
});

describe('lineTextColor', () => {
  it('uses black on lines 11 and 12, whose official white text fails AA', () => {
    expect(lineTextColor('1E8CC6')).toBe('#000000');
    expect(lineTextColor('65B147')).toBe('#000000');
  });

  it('uses white on dark colors and black on light ones', () => {
    expect(lineTextColor('000000')).toBe('#FFFFFF');
    expect(lineTextColor('166C4B')).toBe('#FFFFFF');
    expect(lineTextColor('FFCF17')).toBe('#000000');
    expect(lineTextColor('#FFFFFF')).toBe('#000000');
  });
});

describe('routeSlug', () => {
  it('lowercases the short name', () => {
    expect(routeSlug('C2')).toBe('c2');
    expect(routeSlug('01')).toBe('01');
  });
});

describe('compareShortNames', () => {
  it('sorts numbers numerically, then letters', () => {
    const names = ['C2', '101', 'E', '02', '14', 'O1', '01', 'RB', '46'];
    expect(names.sort(compareShortNames)).toEqual([
      '01',
      '02',
      '14',
      '46',
      '101',
      'C2',
      'E',
      'O1',
      'RB',
    ]);
  });
});
