/**
 * Metni eşleştirme için normalize eder.
 * "Kaydet", " kaydet ", "KAYDET" aynı kelime sayılır.
 *
 * toLocaleLowerCase('tr-TR') şart: "İ" → "i", "I" → "ı".
 * Düz toLowerCase() "I" harfini "i" yapar ve Türkçe kelimeyi bozar.
 */
export function normalizeText(text: string): string {
  return text.trim().replace(/\s+/g, ' ').toLocaleLowerCase('tr-TR');
}
