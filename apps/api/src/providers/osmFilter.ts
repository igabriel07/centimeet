/**
 * Ελέγχει αν οι ετικέτες ενός μέρους OSM ταιριάζουν σε φίλτρα τύπου Overpass, π.χ.
 *   [amenity=cafe] · [amenity~"^(restaurant|fast_food)$"][cuisine~"pizza"] · ["diet:vegan"~"yes|only"]
 * Έτσι τα ίδια φίλτρα (categories.ts) δουλεύουν και πάνω στον δικό μας πίνακα osm_places.
 * Όπως στο Overpass: `=` ακριβής τιμή, `~` regex (χωρίς διάκριση άγνωστων κλειδιών → δεν ταιριάζει),
 * `!~` αρνητικό regex (ταιριάζει και όταν λείπει το κλειδί).
 */
type Cond = { key: string; op: '=' | '~' | '!~'; value: string; re?: RegExp };

const parsed = new Map<string, Cond[] | null>();

/** «[a=b][c~"d"]» → συνθήκες· null αν το φίλτρο δεν διαβάζεται (τότε δεν ταιριάζει τίποτα) */
export function parseFilter(filter: string): Cond[] | null {
  const hit = parsed.get(filter);
  if (hit !== undefined) return hit;
  const out: Cond[] = [];
  let i = 0;
  const s = filter.trim();
  const readToken = (stops: string): string | null => {
    if (s[i] === '"') {
      let v = '';
      i++;
      while (i < s.length && s[i] !== '"') {
        if (s[i] === '\\' && i + 1 < s.length) i++;
        v += s[i++];
      }
      if (s[i] !== '"') return null;
      i++;
      return v;
    }
    let v = '';
    while (i < s.length && !stops.includes(s[i]!)) v += s[i++];
    return v.trim();
  };
  try {
    while (i < s.length) {
      if (s[i] !== '[') return save(filter, null);
      i++;
      let key = readToken('=~]');
      let op: Cond['op'] | undefined = s[i] === '=' ? '=' : s[i] === '~' ? '~' : undefined;
      // «[cuisine!~"…"]»: το «!» διαβάστηκε ως μέρος του κλειδιού
      if (op === '~' && key?.endsWith('!')) {
        key = key.slice(0, -1).trim();
        op = '!~';
      }
      if (!key || !op) return save(filter, null);
      i++;
      const value = readToken(']');
      if (value == null || s[i] !== ']') return save(filter, null);
      i++;
      out.push(op === '=' ? { key, op, value } : { key, op, value, re: new RegExp(value) });
    }
  } catch {
    return save(filter, null);
  }
  return save(filter, out.length ? out : null);
}

function save(filter: string, v: Cond[] | null) {
  parsed.set(filter, v);
  return v;
}

export function matchesFilter(tags: Record<string, string>, filter: string): boolean {
  const conds = parseFilter(filter);
  if (!conds) return false;
  return conds.every((c) => {
    const v = tags[c.key];
    if (c.op === '!~') return v == null || !c.re!.test(v);
    if (v == null) return false;
    return c.op === '=' ? v === c.value : c.re!.test(v);
  });
}

export const matchesAny = (tags: Record<string, string>, filters: string[]) => filters.some((f) => matchesFilter(tags, f));

/** Προ-φίλτρο για τη βάση (places_near p_any): από κάθε φίλτρο η πρώτη συνθήκη — «κλειδί=τιμή» ή απλώς «υπάρχει το κλειδί».
 *  null = δεν γίνεται (κάποιο φίλτρο δεν διαβάζεται) → χωρίς προ-φίλτρο. */
export function prefilterOf(filters: string[]): { k: string; v?: string }[] | null {
  const out = new Map<string, { k: string; v?: string }>();
  for (const f of filters) {
    const first = parseFilter(f)?.[0];
    if (!first) return null;
    const item = first.op === '=' ? { k: first.key, v: first.value } : { k: first.key };
    out.set(JSON.stringify(item), item);
  }
  // «υπάρχει το κλειδί» καλύπτει και κάθε «κλειδί=τιμή» του ίδιου κλειδιού
  const keysOnly = new Set([...out.values()].filter((x) => x.v === undefined).map((x) => x.k));
  return [...out.values()].filter((x) => x.v === undefined || !keysOnly.has(x.k));
}
