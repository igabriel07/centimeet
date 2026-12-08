/**
 * 🗺️ Γεμίζει τον πίνακα osm_places (Supabase) με μαγαζιά, parking & περιοχές (γειτονιές, πόλεις) από OpenStreetMap.
 * Τρέχει μηνιαία από το GitHub Actions (.github/workflows/osm-places.yml) — ή χειροκίνητα:
 *
 *   SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… npx tsx scripts/import-osm-places.ts            # όλη η Ελλάδα
 *   … npx tsx scripts/import-osm-places.ts --bbox 37.95,23.70,38.00,23.76                      # μόνο μια περιοχή (δοκιμή)
 *   … npx tsx scripts/import-osm-places.ts --file ./greece-latest.osm.pbf                      # από αρχείο που έχεις ήδη
 *
 * Πηγή: το ημερήσιο αρχείο της Ελλάδας από τη Geofabrik (~350 MB, δωρεάν, ODbL) — όχι ο δημόσιος Overpass,
 * που έχει αυστηρά όρια (και μας είχε αποκλείσει). Διαβάζεται με δικό μας αναγνώστη (scripts/pbf.ts) σε ~1 λεπτό.
 * Μετά από επιτυχία σβήνει όσα δεν υπάρχουν πια — ΜΟΝΟ αν το νέο σύνολο δεν είναι ύποπτα μικρό.
 */
import { createWriteStream, existsSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { pathToFileURL } from 'node:url';
import { readPbf, type Tags } from './pbf';

export type OsmEl = { type: string; id: number; lat?: number; lon?: number; center?: { lat: number; lon: number }; tags?: Record<string, string> };
export type PlaceInput = {
  id: string;
  kind: 'venue' | 'parking' | 'area';
  name: string | null;
  lat: number;
  lng: number;
  tags: Record<string, string>;
  richness: number;
};

const VENUE_AMENITY = /^(cafe|restaurant|fast_food|bar|pub|biergarten|nightclub|cinema|theatre|ice_cream|music_venue|concert_hall)$/;
const VENUE_SHOP = /^(pastry|confectionery|ice_cream|bakery)$/;
/** Παιχνίδι: escape room, bowling, arcade, mini golf, trampoline */
const VENUE_LEISURE = /^(escape_game|bowling_alley|amusement_arcade|miniature_golf|trampoline_park)$/;
/** Αθλήματα/παιχνίδια με ετικέτα sport — σε γήπεδο/αθλητικό κέντρο/πίστα */
const SPORT_FIELD = /^(pitch|sports_centre|fitness_centre|track)$/;
const SPORTS =
  /(^|;)(soccer|basketball|tennis|padel|climbing|beachvolleyball|beach_volleyball|billiards|snooker|pool|bowling|10pin|9pin|karting|paintball|airsoft)(;|$)/;
/** Αυτά είναι μέρη ακόμα κι αν δεν έχουν leisure (π.χ. αίθουσα μπιλιάρδου) */
const PLAY_SPORTS = /(^|;)(billiards|snooker|pool|bowling|10pin|karting|paintball|airsoft)(;|$)/;
/** Περιοχές για την αναζήτηση («Κουκάκι», «Γκάζι», «Νέα Σμύρνη») */
const AREA_PLACE = /^(city|town|village|suburb|quarter|neighbourhood)$/;

/** Μόνο οι ετικέτες που χρησιμοποιούμε (φίλτρα κατηγοριών, κάρτα μαγαζιού, parking) */
const KEEP =
  /^(name|name:el|name:en|place|amenity|shop|leisure|sport|live_music|cuisine|diet:.+|drink:.+|cocktails|open_air|cinema:type|theatre:.+|opening_hours|website|contact:website|phone|contact:phone|addr:street|addr:housenumber|addr:city|addr:postcode|parking|fee|access|operator|capacity|wheelchair)$/;

export function keepTags(t: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(t)) if (KEEP.test(k) && v.length <= 300) out[k] = v;
  return out;
}

export function richness(t: Record<string, string>): number {
  return (t.opening_hours ? 1 : 0) + (t.website || t['contact:website'] ? 1 : 0) + (t.phone || t['contact:phone'] ? 1 : 0);
}

/** Τι είδους μέρος είναι (null = δεν μας ενδιαφέρει) — μόνο από τις ετικέτες */
export function classify(t: Tags, type: string): PlaceInput['kind'] | null {
  if (t.amenity === 'parking') return t.access === 'private' || t.access === 'no' ? null : 'parking';
  if (!t.name) return null;
  const sport = t.sport ?? '';
  if (
    VENUE_AMENITY.test(t.amenity ?? '') ||
    VENUE_SHOP.test(t.shop ?? '') ||
    VENUE_LEISURE.test(t.leisure ?? '') ||
    (SPORT_FIELD.test(t.leisure ?? '') && SPORTS.test(sport)) ||
    PLAY_SPORTS.test(sport)
  )
    return 'venue';
  if (type === 'node' && AREA_PLACE.test(t.place ?? '')) return 'area';
  return null;
}

/** Στοιχείο OSM (node ή way με κέντρο) → γραμμή πίνακα (null αν δεν μας ενδιαφέρει) */
export function toPlace(e: OsmEl): PlaceInput | null {
  const lat = e.lat ?? e.center?.lat;
  const lng = e.lon ?? e.center?.lon;
  const t = e.tags ?? {};
  if (lat == null || lng == null || !['node', 'way', 'relation'].includes(e.type)) return null;
  const kind = classify(t, e.type);
  if (!kind) return null;
  const tags = keepTags(t);
  return {
    id: `osm:${e.type}/${e.id}`,
    kind,
    name: t['name:el'] ?? t.name ?? null,
    lat: Math.round(lat * 1e7) / 1e7,
    lng: Math.round(lng * 1e7) / 1e7,
    tags,
    richness: richness(tags),
  };
}

export type BBox = [south: number, west: number, north: number, east: number];
const inBox = (lat: number, lng: number, b?: BBox) => !b || (lat >= b[0] && lat <= b[2] && lng >= b[1] && lng <= b[3]);

/**
 * Όλα τα μέρη ενός αρχείου .osm.pbf. Δύο περάσματα: (1) nodes με ετικέτες + ποια ways μας ενδιαφέρουν,
 * (2) οι συντεταγμένες των nodes αυτών των ways → κέντρο (μέσος όρος). Οι relations αγνοούνται (σπάνιες εδώ).
 */
export function placesFromPbf(path: string, bbox?: BBox): PlaceInput[] {
  const out: PlaceInput[] = [];
  const ways: { id: number; tags: Tags; refs: number[] }[] = [];
  const needed = new Set<number>();
  readPbf(path, {
    node: (id, lat, lon, tags) => {
      if (!tags || !inBox(lat, lon, bbox)) return;
      const p = toPlace({ type: 'node', id, lat, lon, tags });
      if (p) out.push(p);
    },
    way: (id, tags, refs) => {
      if (!refs.length || !classify(tags, 'way')) return;
      ways.push({ id, tags, refs });
      for (const r of refs) needed.add(r);
    },
  });
  const coords = new Map<number, [number, number]>();
  readPbf(path, {
    node: (id, lat, lon) => {
      if (needed.has(id)) coords.set(id, [lat, lon]);
    },
  });
  for (const w of ways) {
    const pts = w.refs.map((r) => coords.get(r)).filter((c): c is [number, number] => !!c);
    if (!pts.length) continue;
    const lat = pts.reduce((s, c) => s + c[0], 0) / pts.length;
    const lon = pts.reduce((s, c) => s + c[1], 0) / pts.length;
    if (!inBox(lat, lon, bbox)) continue;
    const p = toPlace({ type: 'way', id: w.id, center: { lat, lon }, tags: w.tags });
    if (p) out.push(p);
  }
  return out;
}

const PBF_URL = process.env.OSM_PBF_URL ?? 'https://download.geofabrik.de/europe/greece-latest.osm.pbf';

/** Κατεβάζει το αρχείο της Geofabrik (αν δεν υπάρχει ήδη φρέσκο, < 20 ώρες) */
async function downloadPbf(): Promise<string> {
  const file = join(tmpdir(), 'centimeet-greece-latest.osm.pbf');
  if (existsSync(file) && Date.now() - statSync(file).mtimeMs < 20 * 3600_000) return file;
  console.log(`→ Λήψη ${PBF_URL}`);
  const res = await fetch(PBF_URL, { headers: { 'User-Agent': 'CentiMeet-import/2.0 (monthly)' }, signal: AbortSignal.timeout(30 * 60_000) });
  if (!res.ok || !res.body) throw new Error(`Λήψη: HTTP ${res.status}`);
  await pipeline(Readable.fromWeb(res.body as import('node:stream/web').ReadableStream), createWriteStream(file));
  console.log(`✓ ${(statSync(file).size / 1e6).toFixed(0)} MB`);
  return file;
}

function headers(key: string) {
  return { 'Content-Type': 'application/json', apikey: key, ...(key.startsWith('eyJ') ? { Authorization: `Bearer ${key}` } : {}) };
}

async function rpc<T>(url: string, key: string, fn: string, body: unknown): Promise<T> {
  const res = await fetch(`${url}/rest/v1/rpc/${fn}`, { method: 'POST', headers: headers(key), body: JSON.stringify(body) });
  if (!res.ok) throw new Error(`${fn}: HTTP ${res.status} ${await res.text()}`);
  return (await res.json()) as T;
}

async function countRows(url: string, key: string): Promise<number> {
  const res = await fetch(`${url}/rest/v1/osm_places?select=id`, { headers: { ...headers(key), Prefer: 'count=exact', Range: '0-0' } });
  if (!res.ok) throw new Error(`count: HTTP ${res.status}`);
  return Number(res.headers.get('content-range')?.split('/')[1] ?? 0);
}

async function main() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('Χρειάζονται SUPABASE_URL και SUPABASE_SERVICE_ROLE_KEY');
  const i = process.argv.indexOf('--bbox');
  const bbox = i > 0 ? (process.argv[i + 1]!.split(',').map(Number) as BBox) : undefined;

  const f = process.argv.indexOf('--file');
  const started = new Date();
  const before = await countRows(url, key);
  const file = f > 0 ? process.argv[f + 1]! : await downloadPbf();
  console.log(`→ Ανάγνωση ${file}`);
  const places = [...new Map(placesFromPbf(file, bbox).map((p) => [p.id, p])).values()];
  const count = (k: PlaceInput['kind']) => places.filter((p) => p.kind === k).length;
  console.log(`✓ ${places.length} μέρη (${count('venue')} μαγαζιά, ${count('parking')} parking, ${count('area')} περιοχές)`);

  for (let k = 0; k < places.length; k += 2000) {
    await rpc<number>(url, key, 'upsert_osm_places', { p_rows: places.slice(k, k + 2000) });
    process.stdout.write(`\r  αποθήκευση ${Math.min(k + 2000, places.length)}/${places.length}`);
  }
  console.log('');

  // Σβήσιμο όσων δεν υπάρχουν πια: μόνο για πλήρη εισαγωγή (όχι bbox) και αν δεν «χάθηκε» πάνω από 20%
  if (!bbox && places.length >= before * 0.8) {
    const removed = await rpc<number>(url, key, 'prune_osm_places', { p_since: started.toISOString() });
    console.log(`🧹 σβήστηκαν ${removed} παλιά μέρη`);
  } else if (!bbox) {
    console.warn(`⚠️ Ύποπτα λίγα αποτελέσματα (${places.length} < 80% των ${before}) — ΔΕΝ σβήνω παλιά δεδομένα`);
  }
  console.log(`✅ Τέλος σε ${Math.round((Date.now() - started.getTime()) / 1000)}″ · σύνολο στη βάση: ${await countRows(url, key)}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((e) => {
    console.error(`❌ ${e instanceof Error ? e.message : String(e)}`);
    process.exit(1);
  });
}
