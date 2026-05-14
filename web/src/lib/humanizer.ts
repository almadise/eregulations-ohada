/**
 * Nettoie les textes generes par IA : ponctuation typographique,
 * emojis, markdown residuel et formulations trop "robotiques".
 */
const AI_PHRASES = [
  /\bEn conclusion,?\s*/gi,
  /\bIl est (important|essentiel|crucial) de noter que\s*/gi,
  /\bIl convient de (noter|souligner|preciser) que\s*/gi,
  /\bEn resume,?\s*/gi,
  /\bPour resumer,?\s*/gi,
  /\bDans un premier temps,?\s*/gi,
  /\bDans un second temps,?\s*/gi,
  /\bN'hesitez pas a\s*/gi,
  /\bVoici (un apercu|une explication)\s*(de|:)?\s*/gi,
];

export function humanize(text: string): string {
  if (!text) return text;

  let out = text;

  for (const pattern of AI_PHRASES) {
    out = out.replace(pattern, "");
  }

  out = out
    .replace(/[\u2014\u2013]/g, ", ")
    .replace(/[\u2022\u2023\u25E6\u2043\u2219]/g, "-")
    .replace(/[\u2018\u2019\u2032]/g, "'")
    .replace(/[\u201C\u201D\u2033]/g, '"')
    .replace(/\u00AB\s?/g, '"')
    .replace(/\s?\u00BB/g, '"')
    .replace(/\u2026/g, "...")
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/[⚠️🔴✅❌📍📂⏱💰🇨🇲✓✗→•]/g, "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/_([^_]+)_/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/,\s*,/g, ",")
    .replace(/\s+([,.;:!?])/g, "$1")
    .replace(/([,.;:!?])([^\s\d])/g, "$1 $2")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/  +/g, " ")
    .trim();

  return out;
}

export function humanizeParagraphs(text: string): string {
  return humanize(text)
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .join("\n\n");
}
