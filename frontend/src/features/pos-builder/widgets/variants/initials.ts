/** "Café crème" -> "CC", "Espresso" -> "ES": the tile's mark when there is no photo. */
export function initialsOf(name: string): string {
  const words = name.replace(/[^\p{L}\p{N} ]/gu, ' ').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  if (words.length === 1) return words[0]!.slice(0, 2).toUpperCase();
  return `${words[0]![0]}${words[1]![0]}`.toUpperCase();
}

/** « Lait 1 L » -> « La »: the mark a cashier looks for. */
export function lettersOf(name: string): string {
  const word = name.replace(/[^\p{L}\p{N} ]/gu, ' ').trim().split(/\s+/)[0] ?? '';
  const [first = '?', second = ''] = [...word];
  return first.toUpperCase() + second.toLowerCase();
}
