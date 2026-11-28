import { parse } from 'csv-parse/sync';
import { z } from 'astro/zod';

/**
 * Parses a GTFS CSV file (UTF-8, optional BOM) and validates every row.
 * @param {Uint8Array | string} input - Raw file contents.
 * @param {z.ZodType} schema - Row schema; extra columns are ignored.
 * @param {string} fileName - Used in error messages.
 * @returns {z.output<S>[]} Validated rows; empty when the file only has a header.
 * @throws {Error} On malformed CSV or the first invalid row.
 */
export function parseGtfsCsv<S extends z.ZodType>(
  input: Uint8Array | string,
  schema: S,
  fileName: string,
): z.output<S>[] {
  let records: Record<string, string>[];
  try {
    records = parse<Record<string, string>>(input, {
      bom: true,
      columns: true,
      skip_empty_lines: true,
    });
  } catch (error) {
    throw new Error(`${fileName}: invalid CSV (${errorMessage(error)})`, { cause: error });
  }

  return records.map((record, index) => {
    const result = schema.safeParse(record);
    if (!result.success) {
      // +2: 1-based line numbers plus the header line.
      throw new Error(`${fileName} line ${String(index + 2)}: ${z.prettifyError(result.error)}`);
    }
    return result.data;
  });
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
