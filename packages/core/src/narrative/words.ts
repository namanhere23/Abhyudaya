/** Word limits for drafted text (FR-NAR-01: athlete summaries ≤ 120 words). */

export const countWords = (text: string): number => text.trim().split(/\s+/).filter(Boolean).length;

/**
 * Cuts a text to at most `max` words, ending at the last full sentence that fits (". ", "। ", "! ", "? ");
 * when no sentence fits, the cut falls on a word and gets an ellipsis.
 */
export function limitWords(text: string, max: number): string {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length <= max) return words.join(' ');
  const head = words.slice(0, max);
  for (let i = head.length - 1; i >= 0; i--)
    if (/[.!?।]$/.test(head[i]!)) return head.slice(0, i + 1).join(' ');
  return `${head.join(' ')}…`;
}
