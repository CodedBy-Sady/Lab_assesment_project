/**
 * Collapses consecutive whitespace into a single space and trims leading/trailing whitespace.
 */
export function cleanText(value: string): string {
  return value.trim().replace(/\s+/g, ' ');
}

/**
 * Normalizes text for case-insensitive, whitespace-normalized comparisons and uniqueness keys.
 */
export function normalizeText(value: string): string {
  return cleanText(value).toLowerCase();
}

/**
 * Cleans optional text and converts empty/whitespace-only values to null.
 */
export function cleanOptionalText(value: string | null | undefined): string | null {
  if (value == null) {
    return null;
  }
  const cleaned = cleanText(value);
  return cleaned.length === 0 ? null : cleaned;
}

/**
 * Normalizes optional text for composite uniqueness keys.
 */
export function normalizeOptionalText(value: string | null | undefined): string {
  const cleaned = cleanOptionalText(value);
  return cleaned === null ? '' : cleaned.toLowerCase();
}
