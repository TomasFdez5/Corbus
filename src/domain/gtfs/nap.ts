import { z } from 'astro/zod';

// NAP API v2 responses (https://nap.transportes.gob.es/api/swagger/v2/swagger.json), only used fields.

export const napFileSchema = z.object({
  id: z.number().int().positive(),
  nombreTipoFichero: z.string(),
  fechaActualizacion: z.string(),
  esValido: z.boolean().nullish(),
  tamanio: z.number().nullish(),
});

export const napDatasetResponseSchema = z.object({
  success: z.boolean(),
  message: z.string().nullish(),
  data: z
    .object({ id: z.number(), nombre: z.string(), ficheros: z.array(napFileSchema) })
    .nullish(),
});

export const napDownloadResponseSchema = z.object({
  success: z.boolean(),
  message: z.string().nullish(),
  data: z.object({ enlaceDescarga: z.url(), nombreFichero: z.string() }).nullish(),
});

export type NapFile = z.output<typeof napFileSchema>;

/**
 * Picks the GTFS zip among the dataset files (its id changes with every update).
 * @throws {Error} When there is no GTFS-ZIP file or it is flagged as invalid.
 */
export function selectGtfsFile(files: readonly NapFile[]): NapFile {
  const candidates = files.filter((file) => file.nombreTipoFichero === 'GTFS-ZIP');
  // Prefer the most recently updated if the dataset ever lists several.
  const [file] = candidates.sort((a, b) =>
    b.fechaActualizacion.localeCompare(a.fechaActualizacion),
  );
  if (!file) {
    throw new Error('NAP dataset has no GTFS-ZIP file');
  }
  if (file.esValido === false) {
    throw new Error(`NAP flags GTFS file ${String(file.id)} as invalid`);
  }
  return file;
}
