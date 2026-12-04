/**
 * 🌐 Ονόματα & διευθύνσεις στα αγγλικά: τα δεδομένα (OpenStreetMap, Photon) είναι κυρίως ελληνικά.
 *  - latinize: μεταγραφή ελληνικών → λατινικά (ELOT 743, απλοποιημένο): «Ερμού 84» → «Ermou 84»
 *  - γνωστά ονόματα με αγγλική μορφή (Αθήνα → Athens) και σταθερές φράσεις (π.χ. είδη parking)
 *  - localizeDeep: εφαρμόζεται σε απαντήσεις του API (μαγαζιά, περιοχές, προτάσεις διευθύνσεων)
 */

const GREEK = /[Ͱ-Ͽἀ-῿]/;
export const hasGreek = (s: string) => GREEK.test(s);

const strip = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').normalize('NFC');

const SINGLE: Record<string, string> = {
  α: 'a', β: 'v', γ: 'g', δ: 'd', ε: 'e', ζ: 'z', η: 'i', θ: 'th', ι: 'i', κ: 'k', λ: 'l', μ: 'm', ν: 'n', ξ: 'x', ο: 'o', π: 'p',
  ρ: 'r', σ: 's', ς: 's', τ: 't', υ: 'y', φ: 'f', χ: 'ch', ψ: 'ps', ω: 'o',
};
const DIGRAPH: Record<string, string> = { ου: 'ou', αι: 'ai', ει: 'ei', οι: 'oi', γγ: 'ng', γξ: 'nx', γχ: 'nch' };
/** Μετά από αυ/ευ/ηυ: άηχο σύμφωνο ή τέλος → f, αλλιώς v */
const VOICELESS = new Set(['θ', 'κ', 'ξ', 'π', 'σ', 'ς', 'τ', 'φ', 'χ', 'ψ']);
const isLetter = (ch: string | undefined) => !!ch && /\p{L}/u.test(ch);

function caseLike(src: string, out: string, nextSrc: string | undefined): string {
  if (src === src.toLowerCase()) return out;
  // ΟΛΟ ΚΕΦΑΛΑΙΑ → κεφαλαία· αλλιώς μόνο το πρώτο
  const allCaps = nextSrc != null && isLetter(nextSrc) && nextSrc === nextSrc.toUpperCase() && nextSrc !== nextSrc.toLowerCase();
  return allCaps ? out.toUpperCase() : out.charAt(0).toUpperCase() + out.slice(1);
}

export function latinize(input: string): string {
  if (!hasGreek(input)) return input;
  const s = strip(input);
  let out = '';
  for (let i = 0; i < s.length; ) {
    const ch = s[i]!;
    const lo = ch.toLowerCase();
    const next = s[i + 1]?.toLowerCase();
    const pair = next ? lo + next : '';
    // αυ / ευ / ηυ
    if (next === 'υ' && (lo === 'α' || lo === 'ε' || lo === 'η')) {
      const after = s[i + 2]?.toLowerCase();
      const v = !after || !isLetter(after) || VOICELESS.has(after) ? 'f' : 'v';
      out += caseLike(ch, { α: 'a', ε: 'e', η: 'i' }[lo]! + v, s[i + 1]);
      i += 2;
      continue;
    }
    // μπ / ντ στην αρχή λέξης → b / d
    const wordStart = !isLetter(s[i - 1]);
    if (wordStart && (pair === 'μπ' || pair === 'ντ')) {
      out += caseLike(ch, pair === 'μπ' ? 'b' : 'd', s[i + 1]);
      i += 2;
      continue;
    }
    if (wordStart && pair === 'γκ') {
      out += caseLike(ch, 'g', s[i + 1]);
      i += 2;
      continue;
    }
    if (DIGRAPH[pair]) {
      out += caseLike(ch, DIGRAPH[pair]!, s[i + 1]);
      i += 2;
      continue;
    }
    const m = SINGLE[lo];
    out += m ? caseLike(ch, m, s[i + 1]) : ch;
    i += 1;
  }
  return out;
}

/** Ολόκληρες φράσεις με καθιερωμένη αγγλική μορφή (μετά την αφαίρεση τόνων, πεζά) */
const PHRASES: Record<string, string> = {
  αθηνα: 'Athens',
  'δημος αθηναιων': 'Municipality of Athens',
  θεσσαλονικη: 'Thessaloniki',
  πειραιας: 'Piraeus',
  πειραιευς: 'Piraeus',
  ελλαδα: 'Greece',
  αττικη: 'Attica',
  'σημειο στον χαρτη': 'Point on the map',
  'υπογειο parking': 'Underground parking',
  'πολυωροφο parking': 'Multi-storey parking',
  'θεσεις στον δρομο': 'Street parking',
};

/** Ένα κείμενο (π.χ. «Ερμού 84, Αθήνα 105 63») στα αγγλικά — κάθε κομμάτι ανάμεσα σε κόμματα ξεχωριστά */
export function localizeText(s: string): string;
export function localizeText(s: string | undefined): string | undefined;
export function localizeText(s: string | undefined): string | undefined {
  if (!s || !hasGreek(s)) return s;
  return s
    .split(',')
    .map((part) => {
      const lead = part.match(/^\s*/)![0];
      const core = part.trim();
      const key = strip(core).toLowerCase();
      if (PHRASES[key]) return lead + PHRASES[key];
      // «Αθήνα 105 63» → «Athens 105 63»
      const m = core.match(/^(.*?)(\s+\d{3}\s?\d{2})$/);
      if (m && PHRASES[strip(m[1]!).toLowerCase()]) return lead + PHRASES[strip(m[1]!).toLowerCase()] + m[2];
      return lead + latinize(core);
    })
    .join(',');
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
const hasLoc = (o: Obj) => isObj(o.location) || isObj(o.center);

/**
 * Απάντηση του API → αγγλικά: μαγαζιά/σημεία (name, address · nameEn αν υπάρχει), περιοχές (label),
 * προτάσεις διευθύνσεων (mainText, secondaryText), δομημένα μέρη διεύθυνσης (parts). Αλλάζει το αντικείμενο επιτόπου.
 */
export function localizeDeep<T>(value: T): T {
  const walk = (v: unknown, depth: number): void => {
    if (depth > 12) return;
    if (Array.isArray(v)) {
      for (const x of v) walk(x, depth + 1);
      return;
    }
    if (!isObj(v)) return;
    if (typeof v.name === 'string' && hasLoc(v)) {
      v.name = typeof v.nameEn === 'string' && v.nameEn ? v.nameEn : localizeText(v.name);
      if (typeof v.address === 'string') v.address = localizeText(v.address);
    }
    if (typeof v.label === 'string' && hasLoc(v)) v.label = localizeText(v.label);
    if (typeof v.mainText === 'string' && typeof v.placeId === 'string') {
      v.mainText = localizeText(v.mainText);
      if (typeof v.secondaryText === 'string') v.secondaryText = localizeText(v.secondaryText);
    }
    for (const [k, x] of Object.entries(v)) {
      if (k === 'parts' && isObj(x)) {
        for (const [pk, pv] of Object.entries(x)) if (typeof pv === 'string') x[pk] = localizeText(pv);
      } else if (typeof x === 'object') walk(x, depth + 1);
    }
  };
  walk(value, 0);
  return value;
}

/** «ΤΚ» στο κείμενο; (π.χ. «106 73» ή «10673») — τότε η διεύθυνση θεωρείται πλήρης */
export const hasPostcode = (s: string | undefined) => !!s && /\b\d{3}\s?\d{2}\b/.test(s);

export type AddressParts = { street?: string; area?: string; city?: string; postcode?: string };

/** «Οδός αρ., Περιοχή, Πόλη ΤΚ» (χωρίς διπλά) */
export function joinAddress(p: AddressParts): string {
  // ΤΚ πάντα «106 78»
  const postcode = p.postcode?.replace(/^(\d{3})\s?(\d{2})$/, '$1 $2');
  const cityLine = [p.city, postcode].filter(Boolean).join(' ');
  const parts = [p.street, p.area && p.area !== p.city ? p.area : undefined, cityLine].filter((x): x is string => !!x && !!x.trim());
  return parts.filter((x, i) => parts.indexOf(x) === i).join(', ');
}
