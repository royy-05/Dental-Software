/**
 * Ensures brand primary colors maintain at least WCAG AA (4.5:1) contrast against white text.
 * Falls back safely to Kivi Forest Teal (#0D4F4B) when a configured color is too light or invalid.
 */
function relativeLuminance(hex: string): number | null {
  const clean = hex.trim().replace(/^#/, "");
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const channel = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

export function safeBrandColor(input?: string | null, fallback = "#0D4F4B"): string {
  if (!input) return fallback;
  const lum = relativeLuminance(input);
  if (lum === null) return fallback;
  // Contrast vs white (luminance 1.0): (1.0 + 0.05) / (lum + 0.05) >= 4.5
  const contrastWithWhite = 1.05 / (lum + 0.05);
  return contrastWithWhite >= 4.5 ? input : fallback;
}
