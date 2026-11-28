import type { LineTextColor } from './schema.ts';

const HEX_COLOR = /^#?([0-9a-f]{6})$/i;

// Numeric collation sorts "01" < "02" < "14" < "101" < "C2" < "E".
const shortNameCollator = new Intl.Collator('es', { numeric: true, sensitivity: 'base' });

/** Strips the "L01: " / "L-O1: " style prefix from a GTFS route_long_name. */
export function cleanRouteLongName(longName: string): string {
  return longName.replace(/^L-?[0-9A-Z]+:\s*/, '').trim();
}

/**
 * Normalizes a GTFS color ("166c4b") into "#166C4B".
 * @throws {Error} When the value is not a 6-digit hex color.
 */
export function normalizeHexColor(value: string): string {
  const match = HEX_COLOR.exec(value.trim());
  if (!match?.[1]) {
    throw new Error(`Invalid hex color: "${value}"`);
  }
  return `#${match[1].toUpperCase()}`;
}

/**
 * Picks black or white text for a line badge, whichever has the higher WCAG contrast.
 * GTFS route_text_color is ignored because some official pairs fail AA.
 * @param {string} hex - Background color, with or without "#".
 * @returns {LineTextColor} "#000000" or "#FFFFFF".
 */
export function lineTextColor(hex: string): LineTextColor {
  const luminance = relativeLuminance(normalizeHexColor(hex));
  const contrastWithBlack = (luminance + 0.05) / 0.05;
  const contrastWithWhite = 1.05 / (luminance + 0.05);
  return contrastWithBlack >= contrastWithWhite ? '#000000' : '#FFFFFF';
}

/** URL slug for /linea/[slug]: the lowercased short name. */
export function routeSlug(shortName: string): string {
  return shortName.trim().toLowerCase();
}

export function compareShortNames(a: string, b: string): number {
  return shortNameCollator.compare(a, b);
}

function relativeLuminance(hex: string): number {
  const channels = [1, 3, 5].map((start) => {
    const value = Number.parseInt(hex.slice(start, start + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  const [red = 0, green = 0, blue = 0] = channels;
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}
