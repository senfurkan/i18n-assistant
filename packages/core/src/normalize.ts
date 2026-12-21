/**
 * Normalizes text for matching.
 * "Kaydet", " kaydet " and "KAYDET" count as the same word.
 *
 * toLocaleLowerCase('tr-TR') is required: "İ" → "i", "I" → "ı".
 * A plain toLowerCase() turns "I" into "i" and corrupts Turkish words.
 */
export function normalizeText(text: string): string {
  return text.trim().replace(/\s+/g, ' ').toLocaleLowerCase('tr-TR');
}
