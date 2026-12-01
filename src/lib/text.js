export function trimToMaxChars(text, maxChars) {
  if (typeof text !== "string") return { text: null, truncated: false };
  if (text.length <= maxChars) return { text, truncated: false };
  return { text: text.slice(text.length - maxChars), truncated: true };
}
