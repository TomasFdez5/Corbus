import { describe, expect, it } from 'vitest';

import { selectGtfsFile, type NapFile } from './nap.ts';

const file = (overrides: Partial<NapFile>): NapFile => ({
  id: 1,
  nombreTipoFichero: 'GTFS-ZIP',
  fechaActualizacion: '2026-11-20T08:00:00Z',
  esValido: true,
  tamanio: 1,
  ...overrides,
});

describe('selectGtfsFile', () => {
  it('picks the GTFS-ZIP file', () => {
    const files = [file({ id: 7, nombreTipoFichero: 'NETEX' }), file({ id: 1573 })];
    expect(selectGtfsFile(files).id).toBe(1573);
  });

  it('prefers the most recently updated GTFS-ZIP', () => {
    const files = [
      file({ id: 1, fechaActualizacion: '2026-11-13T08:00:00Z' }),
      file({ id: 2, fechaActualizacion: '2026-11-20T08:00:00Z' }),
    ];
    expect(selectGtfsFile(files).id).toBe(2);
  });

  it('fails when there is no GTFS-ZIP or it is invalid', () => {
    expect(() => selectGtfsFile([file({ nombreTipoFichero: 'NETEX' })])).toThrow(/no GTFS-ZIP/);
    expect(() => selectGtfsFile([file({ esValido: false })])).toThrow(/invalid/);
  });
});
