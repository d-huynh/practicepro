/** Search by words, in any order, without regard to case and accents. */
const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
export function finds(what: string) {
  const words = plain(what).split(/\s+/).filter(Boolean);
  return (text: string) => { const t = plain(text); return words.every(w => t.includes(w)); };
}
