/** Αναζήτηση χωρίς τόνους/κεφαλαία: «ελενη» βρίσκει «Ελένη» */
export const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

/** true αν το query (κενό = όλα) υπάρχει σε κάποιο από τα πεδία */
export function matches(query: string, ...fields: (string | null | undefined)[]) {
  const q = norm(query.trim());
  return !q || norm(fields.filter(Boolean).join(' ')).includes(q);
}
