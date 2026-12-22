/** Adds digit grouping for display only. */
export function group(text: string, locale = 'en-US'): string {
  return text.replace(/(?<![\d.])\d{4,}(?=(\.\d+)?(?![\de]))/g, (d) => (d.length > 15 ? d : BigInt(d).toLocaleString(locale)))
}
