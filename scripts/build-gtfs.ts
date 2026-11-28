// Downloads the Aucorsa GTFS from the NAP and writes validated JSON to src/data/gtfs/.
// Usage: pnpm gtfs:build [--zip <path>]
import { existsSync } from 'node:fs';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { parseArgs } from 'node:util';
import { unzipSync } from 'fflate';

import {
  buildGtfsData,
  REQUIRED_GTFS_FILES,
  serializeGtfsData,
  type GtfsFileName,
  type GtfsFiles,
  type GtfsOutputFile,
  type GtfsSource,
} from '../src/domain/gtfs/build.ts';
import {
  napDatasetResponseSchema,
  napDownloadResponseSchema,
  selectGtfsFile,
} from '../src/domain/gtfs/nap.ts';

const NAP_API = 'https://nap.transportes.gob.es/api/v2';
const DATASET_ID = 1375;
const CACHE_DIR = '.cache/gtfs';
const OUTPUT_DIR = 'src/data/gtfs';
const REQUEST_TIMEOUT_MS = 60_000;
const OUTPUT_FILES: readonly GtfsOutputFile[] = [
  'meta.json',
  'routes.json',
  'stops.json',
  'patterns.json',
  'shapes.json',
  'paths.json',
  'schedule.json',
];

async function main(): Promise<void> {
  const { values } = parseArgs({ options: { zip: { type: 'string' } }, strict: true });
  const builtAt = new Date().toISOString();

  const { zip, source } =
    values.zip === undefined
      ? await downloadFromNap()
      : { zip: await readLocalZip(values.zip), source: { fileId: 0, updatedAt: builtAt } };

  const data = buildGtfsData(unzipGtfs(zip), source, builtAt);
  const outputs = serializeGtfsData(data);

  // Write every file to a temp name first so a failure never leaves a partial set.
  await mkdir(OUTPUT_DIR, { recursive: true });
  const entries = OUTPUT_FILES.map((name) => [name, outputs[name]] as const);
  await Promise.all(
    entries.map(([name, text]) => writeFile(join(OUTPUT_DIR, `${name}.tmp`), text)),
  );
  await Promise.all(
    entries.map(([name]) => rename(join(OUTPUT_DIR, `${name}.tmp`), join(OUTPUT_DIR, name))),
  );

  console.log(
    `GTFS ${data.meta.feedVersion}: ${String(data.routes.length)} routes, ${String(data.stops.length)} stops, ` +
      `${String(data.patterns.length)} patterns, ${String(Object.keys(data.schedule.trips).length)} trips; service ${data.meta.serviceStart} → ${data.meta.serviceEnd}`,
  );
  for (const [name, text] of entries) {
    console.log(`  ${OUTPUT_DIR}/${name} ${formatSize(Buffer.byteLength(text))}`);
  }
}

async function downloadFromNap(): Promise<{ zip: Uint8Array; source: GtfsSource }> {
  const apiKey = process.env.NAP_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('NAP_API_KEY is not set (add it to .env or the environment)');
  }
  const headers = { ApiKey: apiKey, Accept: 'application/json' };

  const dataset = napDatasetResponseSchema.parse(
    await fetchJson(`${NAP_API}/conjunto-dato/${String(DATASET_ID)}`, headers, 'dataset metadata'),
  );
  if (!dataset.success || !dataset.data) {
    throw new Error(`NAP dataset request failed: ${dataset.message ?? 'no data'}`);
  }
  const file = selectGtfsFile(dataset.data.ficheros);
  const source: GtfsSource = { fileId: file.id, updatedAt: file.fechaActualizacion };

  // The NAP sometimes updates a file in place without changing its id, so the date is part of the key.
  const version = file.fechaActualizacion.replace(/[^0-9]/g, '');
  const cachePath = join(CACHE_DIR, `${String(file.id)}-${version}.zip`);
  if (existsSync(cachePath)) {
    console.log(`Using cached NAP file ${String(file.id)} (${cachePath})`);
    return { zip: await readFile(cachePath), source };
  }

  const link = napDownloadResponseSchema.parse(
    await fetchJson(`${NAP_API}/fichero/${String(file.id)}/descarga`, headers, 'download link'),
  );
  if (!link.success || !link.data) {
    throw new Error(`NAP download request failed: ${link.message ?? 'no data'}`);
  }

  // Pre-signed S3 URL: never log it and never send the API key to it.
  const response = await safeFetch(link.data.enlaceDescarga, {}, 'GTFS zip');
  const zip = new Uint8Array(await response.arrayBuffer());
  console.log(`Downloaded ${link.data.nombreFichero} (${formatSize(zip.byteLength)})`);

  await mkdir(CACHE_DIR, { recursive: true });
  await writeFile(`${cachePath}.tmp`, zip);
  await rename(`${cachePath}.tmp`, cachePath);
  return { zip, source };
}

async function fetchJson(
  url: string,
  headers: Record<string, string>,
  label: string,
): Promise<unknown> {
  const response = await safeFetch(url, headers, label);
  return response.json();
}

// Errors only mention the label and status: URLs may carry signatures and headers carry the key.
async function safeFetch(
  url: string,
  headers: Record<string, string>,
  label: string,
): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(url, { headers, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  } catch {
    throw new Error(`Network error while fetching ${label}`);
  }
  if (response.status === 401 || response.status === 403) {
    throw new Error(
      `NAP rejected the request for ${label} (HTTP ${String(response.status)}); check NAP_API_KEY`,
    );
  }
  if (!response.ok) {
    throw new Error(`Request for ${label} failed (HTTP ${String(response.status)})`);
  }
  return response;
}

async function readLocalZip(path: string): Promise<Uint8Array> {
  try {
    const zip = await readFile(path);
    console.log(`Using local zip ${basename(path)} (${formatSize(zip.byteLength)})`);
    return zip;
  } catch {
    throw new Error(`Cannot read zip at ${path}`);
  }
}

function unzipGtfs(zip: Uint8Array): GtfsFiles {
  const required = new Set<string>(REQUIRED_GTFS_FILES);
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(zip, { filter: (file) => required.has(basename(file.name)) });
  } catch {
    throw new Error('The GTFS file is not a valid zip');
  }
  const byName = new Map(Object.entries(entries).map(([name, data]) => [basename(name), data]));

  const missing = REQUIRED_GTFS_FILES.filter((name) => !byName.has(name));
  if (missing.length > 0) {
    throw new Error(`GTFS zip is missing: ${missing.join(', ')}`);
  }
  const file = (name: GtfsFileName): Uint8Array => byName.get(name) ?? new Uint8Array();
  return {
    'calendar.txt': file('calendar.txt'),
    'calendar_dates.txt': file('calendar_dates.txt'),
    'feed_info.txt': file('feed_info.txt'),
    'routes.txt': file('routes.txt'),
    'shapes.txt': file('shapes.txt'),
    'stops.txt': file('stops.txt'),
    'stop_times.txt': file('stop_times.txt'),
    'trips.txt': file('trips.txt'),
  };
}

function formatSize(bytes: number): string {
  return bytes < 1024 ? `${String(bytes)} B` : `${(bytes / 1024).toFixed(1)} KB`;
}

try {
  await main();
} catch (error) {
  // Only the message: causes and stacks could include request details.
  console.error(`gtfs:build failed: ${error instanceof Error ? error.message : String(error)}`);
  await Promise.all(
    OUTPUT_FILES.map((name) => rm(join(OUTPUT_DIR, `${name}.tmp`), { force: true })),
  );
  process.exitCode = 1;
}
