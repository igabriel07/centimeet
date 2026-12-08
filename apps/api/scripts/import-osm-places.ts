/**
 * 🗺️ Γεμίζει τον πίνακα osm_places (Supabase) με μαγαζιά, parking & περιοχές (γειτονιές, πόλεις) από OpenStreetMap.
 * Τρέχει μηνιαία από το GitHub Actions (.github/workflows/osm-places.yml) — ή χειροκίνητα:
 *
 *   SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… npx tsx scripts/import-osm-places.ts            # όλη η Ελλάδα
 *   … npx tsx scripts/import-osm-places.ts --bbox 37.95,23.70,38.00,23.76                      # μόνο μια περιοχή (δοκιμή)
 *
 * Ένα ερώτημα Overpass για όλη τη χώρα (επιτρεπτή χρήση: λίγα μεγάλα ερωτήματα τον μήνα), δοκιμάζει
 * εναλλακτικούς servers αν ο πρώτος είναι απασχολημένος. Μετά από επιτυχία σβήνει όσα δεν υπάρχουν πια —
 * ΜΟΝΟ αν το νέο σύνολο δεν είναι ύποπτα μικρό (προστασία από μισό/χαλασμένο αποτέλεσμα).
 */
import { pathToFileURL } from 'node:url';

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

const VENUE_AMENITY = /^(cafe|restaurant|fast_food|bar|pub|biergarten|nightclub|cinema|theatre|ice_cream)$/;
const VENUE_SHOP = /^(pastry|confectionery|ice_cream|bakery)$/;
/** Περιοχές για την αναζήτηση («Κουκάκι», «Γκάζι», «Νέα Σμύρνη») */
const AREA_PLACE = /^(city|town|village|suburb|quarter|neighbourhood)$/;

/** Μόνο οι ετικέτες που χρησιμοποιούμε (φίλτρα κατηγοριών, κάρτα μαγαζιού, parking) */
const KEEP =
  /^(name|name:el|name:en|place|amenity|shop|cuisine|diet:.+|drink:.+|cocktails|open_air|cinema:type|theatre:.+|opening_hours|website|contact:website|phone|contact:phone|addr:street|addr:housenumber|addr:city|addr:postcode|parking|fee|access|operator|capacity|wheelchair)$/;

export function keepTags(t: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(t)) if (KEEP.test(k) && v.length <= 300) out[k] = v;
  return out;
}

export function richness(t: Record<string, string>): number {
  return (t.opening_hours ? 1 : 0) + (t.website || t['contact:website'] ? 1 : 0) + (t.phone || t['contact:phone'] ? 1 : 0);
}

/** Στοιχείο Overpass → γραμμή πίνακα (null αν δεν μας ενδιαφέρει) */
export function toPlace(e: OsmEl): PlaceInput | null {
  const lat = e.lat ?? e.center?.lat;
  const lng = e.lon ?? e.center?.lon;
  const t = e.tags ?? {};
  if (lat == null || lng == null || !['node', 'way', 'relation'].includes(e.type)) return null;
  const isParking = t.amenity === 'parking';
  const isVenue = (VENUE_AMENITY.test(t.amenity ?? '') || VENUE_SHOP.test(t.shop ?? '')) && !!t.name;
  const isArea = e.type === 'node' && AREA_PLACE.test(t.place ?? '') && !!t.name && !isParking && !isVenue;
  if (!isParking && !isVenue && !isArea) return null;
  if (isParking && (t.access === 'private' || t.access === 'no')) return null;
  const tags = keepTags(t);
  return {
    id: `osm:${e.type}/${e.id}`,
    kind: isParking ? 'parking' : isArea ? 'area' : 'venue',
    name: t['name:el'] ?? t.name ?? null,
    lat: Math.round(lat * 1e7) / 1e7,
    lng: Math.round(lng * 1e7) / 1e7,
    tags,
    richness: richness(tags),
  };
}

export function overpassQuery(bbox?: [number, number, number, number]): string {
  const area = bbox ? `(${bbox.join(',')})` : '(area.gr)';
  return [
    '[out:json][timeout:900][maxsize:1073741824];',
    bbox ? '' : 'area["ISO3166-1"="GR"][admin_level=2]->.gr;',
    '(',
    `nwr["amenity"~"${VENUE_AMENITY.source}"]["name"]${area};`,
    `nwr["shop"~"${VENUE_SHOP.source}"]["name"]${area};`,
    `nwr["amenity"="parking"]${area};`,
    `node["place"~"^(city|town|village|suburb|quarter|neighbourhood)$"]["name"]${area};`,
    ');',
    'out center tags;',
  ].join('');
}

const SERVERS = (
  process.env.OVERPASS_URLS ??
  'https://overpass-api.de/api/interpreter,https://overpass.private.coffee/api/interpreter,https://maps.mail.ru/osm/tools/overpass/api/interpreter'
)
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

async function fetchOverpass(q: string): Promise<OsmEl[]> {
  let last: unknown;
  for (const url of SERVERS) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        console.log(`→ Overpass ${url} (προσπάθεια ${attempt + 1})`);
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'CentiMeet-import/1.0 (monthly)' },
          body: `data=${encodeURIComponent(q)}`,
          signal: AbortSignal.timeout(20 * 60 * 1000),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as { elements?: OsmEl[]; remark?: string };
        // Το Overpass επιστρέφει 200 με «remark» όταν κόβεται από timeout/μνήμη → ελλιπές, δεν το κρατάμε
        if (data.remark && /error|timeout|out of memory/i.test(data.remark)) throw new Error(`Overpass: ${data.remark}`);
        return data.elements ?? [];
      } catch (e) {
        last = e;
        console.warn(`  ✗ ${String(e)}`);
        await new Promise((r) => setTimeout(r, 30_000));
      }
    }
  }
  throw new Error(`Όλοι οι Overpass servers απέτυχαν: ${String(last)}`);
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
  const bbox = i > 0 ? (process.argv[i + 1]!.split(',').map(Number) as [number, number, number, number]) : undefined;

  const started = new Date();
  const before = await countRows(url, key);
  const elements = await fetchOverpass(overpassQuery(bbox));
  const places = [
    ...new Map(
      elements
        .map(toPlace)
        .filter((p): p is PlaceInput => !!p)
        .map((p) => [p.id, p]),
    ).values(),
  ];
  const count = (k: PlaceInput['kind']) => places.filter((p) => p.kind === k).length;
  console.log(`✓ ${elements.length} στοιχεία OSM → ${places.length} μέρη (${count('venue')} μαγαζιά, ${count('parking')} parking, ${count('area')} περιοχές)`);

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
