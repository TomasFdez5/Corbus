import { z } from 'astro/zod';
import { describe, expect, it } from 'vitest';

import { parseGtfsCsv } from './parse.ts';
import { stopRowSchema } from './schema.ts';

const BOM = '﻿';

describe('parseGtfsCsv', () => {
  it('strips the BOM, ignores extra columns and coerces numbers', () => {
    const csv = `${BOM}stop_id,stop_code,stop_name,stop_lat,stop_lon\r\n143,143,"Hospital Reina Sofía",37.866,-4.796\r\n`;
    expect(parseGtfsCsv(csv, stopRowSchema, 'stops.txt')).toEqual([
      { stop_id: '143', stop_name: 'Hospital Reina Sofía', stop_lat: 37.866, stop_lon: -4.796 },
    ]);
  });

  it('accepts bytes as well as strings', () => {
    const bytes = new TextEncoder().encode(`${BOM}a\n1\n`);
    expect(parseGtfsCsv(bytes, z.object({ a: z.string() }), 'x.txt')).toEqual([{ a: '1' }]);
  });

  it('returns no rows for a header-only file', () => {
    expect(parseGtfsCsv('a,b\n', z.object({ a: z.string() }), 'calendar.txt')).toEqual([]);
  });

  it('reports the file and line of an invalid row', () => {
    const csv = 'stop_id,stop_name,stop_lat,stop_lon\n1,A,37.1,-4.1\n2,B,,-4.2\n';
    expect(() => parseGtfsCsv(csv, stopRowSchema, 'stops.txt')).toThrow(/stops\.txt line 3/);
  });

  it('fails when a required column is missing', () => {
    const csv = 'stop_id,stop_name,stop_lat\n1,A,37.1\n';
    expect(() => parseGtfsCsv(csv, stopRowSchema, 'stops.txt')).toThrow(/stop_lon/);
  });

  it('fails on malformed CSV', () => {
    expect(() => parseGtfsCsv('a,b\n1,"2\n', z.object({ a: z.string() }), 'x.txt')).toThrow(
      /x\.txt: invalid CSV/,
    );
  });
});
