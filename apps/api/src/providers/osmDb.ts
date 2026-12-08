/**
 * VENUES_PROVIDER=db — μαγαζιά & parking από τον ΔΙΚΟ ΜΑΣ πίνακα osm_places στο Supabase
 * (γεμίζει μηνιαία από το scripts/import-osm-places.ts). €0, χωρίς Google, χωρίς δημόσιο Overpass.
 * Αναζήτηση: μαγαζιά & περιοχές από τη δική μας βάση (search_osm_places — τόνοι/greeklish), διευθύνσεις
 * (οδός + αριθμός) από τον geocoder (Photon) με όριο χρόνου. Δεδομένα © OpenStreetMap contributors (Venue.fromOsm).
 */
import {
  coreCityLabel,
  joinAddress,
  parseCategories,
  walkMinutes,
  type ActivityCategory,
  type LatLng,
  type ParkingOption,
  type PlaceSuggestion,
  type ResolvedPlace,
  type Venue,
  type VenueActivity,
} from '@centimeet/shared';
import { cached, geoKey, type Cache } from '../lib/cache';
import { ACTIVITY_OSM, osmFiltersFor } from './categories';

/** Πολλές κατηγορίες: εναλλάξ ένα από κάθε μία (πίτσα, sushi, πίτσα…), ώστε να μη «φάει» η μία όλη τη λίστα */
function pickMany(category: string, pick: (filters: string[]) => Venue[]): Venue[] {
  const parts = parseCategories(category);
  if (parts.length <= 1) return pick(osmFiltersFor(category));
  const lists = parts.map((c) => pick(osmFiltersFor(c)));
  const out: Venue[] = [];
  const seen = new Set<string>();
  for (let i = 0; lists.some((l) => i < l.length); i++) {
    for (const l of lists) {
      const v = l[i];
      if (v && !seen.has(v.id)) {
        seen.add(v.id);
        out.push(v);
      }
    }
  }
  return out;
}
import { matchesAny, prefilterOf } from './osmFilter';
import type { Geocoder, PlacesProvider } from './types';

export type PlaceRow = {
  id: string;
  name: string | null;
  lat: number;
  lng: number;
  tags: Record<string, string>;
  richness: number;
  distance_m?: number;
};

/** Γραμμή του πίνακα → Venue (μόνο με όνομα) */
export function rowToVenue(r: PlaceRow): Venue | null {
  const t = r.tags ?? {};
  const name = t['name:el'] ?? r.name ?? t.name;
  if (!name) return null;
  const street = [t['addr:street'], t['addr:housenumber']].filter(Boolean).join(' ');
  // «Οδός αρ., Περιοχή, Πόλη ΤΚ» — όσα υπάρχουν στο OSM (τα υπόλοιπα τα συμπληρώνει η εφαρμογή με reverse geocoding)
  const address = joinAddress({
    street: street || undefined,
    area: t['addr:suburb'],
    city: t['addr:city'] ?? (t['addr:postcode'] ? coreCityLabel({ lat: r.lat, lng: r.lng }) : undefined),
    postcode: t['addr:postcode'],
  });
  const nameEn = t['name:en'] && t['name:en'] !== name ? t['name:en'] : undefined;
  return {
    id: r.id,
    name,
    ...(nameEn ? { nameEn } : {}),
    location: { lat: r.lat, lng: r.lng },
    address: address || undefined,
    phone: t.phone ?? t['contact:phone'],
    source: 'osm',
    fromOsm: true,
  };
}

/** Γραμμή της search_osm_places */
export type SearchRow = PlaceRow & { kind: 'venue' | 'area'; score: number };

/** Αποτέλεσμα αναζήτησης από τη βάση → πρόταση (μαγαζί: όνομα + διεύθυνση · περιοχή: όνομα + πόλη) */
export function searchRowToSuggestion(r: SearchRow): PlaceSuggestion | null {
  if (r.kind === 'area') {
    const name = r.tags?.['name:el'] ?? r.name ?? r.tags?.name;
    if (!name) return null;
    const city = coreCityLabel({ lat: r.lat, lng: r.lng });
    return { placeId: r.id, mainText: name, secondaryText: city && city !== name ? city : undefined, kind: 'area' };
  }
  const v = rowToVenue(r);
  if (!v) return null;
  return { placeId: v.id, mainText: v.name, secondaryText: v.address ?? coreCityLabel(v.location), kind: 'place' };
}

const plainKey = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim();

/** Ο δημόσιος geocoder μπορεί να αργεί/πέφτει → δεν περιμένουμε πάνω από τόσο */
export const GEOCODER_TIMEOUT_MS = 2500;
/** …ή τόσο, αν η βάση βρήκε ήδη μαγαζιά/περιοχές και δεν γράφεις αριθμό (δηλ. μάλλον δεν ψάχνεις διεύθυνση) */
export const GEOCODER_EXTRA_MS = 700;

function withTimeout<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(fallback), ms);
    p.then(
      (v) => resolve(v),
      () => resolve(fallback),
    ).finally(() => clearTimeout(timer));
  });
}

function parkingKind(t: Record<string, string>): ParkingOption['kind'] {
  if (t.parking === 'street_side' || t.parking === 'lane' || t.parking === 'on_street') return 'street';
  if (t.fee === 'yes' || t.operator) return 'private';
  if (t.fee === 'no' || t.access === 'yes') return 'public';
  return 'unknown';
}

function parkingLabel(t: Record<string, string>): string {
  if (t.parking === 'underground') return 'Υπόγειο parking';
  if (t.parking === 'multi-storey') return 'Πολυώροφο parking';
  if (t.parking === 'street_side' || t.parking === 'lane') return 'Θέσεις στον δρόμο';
  return 'Parking';
}

export class DbPlaces implements PlacesProvider {
  constructor(
    private url: string,
    private serviceKey: string,
    private cache: Cache,
    private geocoder: Geocoder,
    private fetchImpl: typeof fetch = fetch,
  ) {}

  private async rpc<T>(fn: string, body: unknown): Promise<T> {
    const res = await this.fetchImpl(`${this.url}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: this.serviceKey,
        ...(this.serviceKey.startsWith('eyJ') ? { Authorization: `Bearer ${this.serviceKey}` } : {}),
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`places db ${res.status}`);
    return (await res.json()) as T;
  }

  /**
   * Τα μέρη ενός είδους στην ακτίνα (cache 1 ώρα ανά ~100 m). any = προ-φίλτρο ετικετών στη βάση, ώστε τα σπάνια
   * (γήπεδα, escape rooms, σινεμά) να μη χάνονται πίσω από τα εκατοντάδες καφέ του κέντρου.
   */
  private near(center: LatLng, radiusM: number, kind: 'venue' | 'parking', any?: { k: string; v?: string }[] | null): Promise<PlaceRow[]> {
    const anyKey = any ? any.map((x) => (x.v ? `${x.k}=${x.v}` : x.k)).join('|') : '*';
    const key = `db:${kind}:${geoKey(center.lat, center.lng)}:${radiusM}:${anyKey}`;
    return cached(this.cache, key, 60 * 60, () =>
      this.rpc<PlaceRow[]>('places_near', {
        p_lat: center.lat,
        p_lng: center.lng,
        p_radius_m: Math.round(radiusM),
        p_kind: kind,
        ...(any ? { p_any: any } : {}),
      }),
    );
  }

  async searchVenues(center: LatLng, activity: VenueActivity, radiusM: number, max: number, category?: string): Promise<Venue[]> {
    const rows = await this.near(center, radiusM, 'venue', prefilterOf([...ACTIVITY_OSM[activity], ...(category ? osmFiltersFor(category) : [])]));
    const pick = (filters: string[]) =>
      rows
        .filter((r) => matchesAny(r.tags ?? {}, filters))
        // Χωρίς βαθμολογίες: πρώτα όσα έχουν ωράριο / website / τηλέφωνο, μετά τα πιο κοντινά
        .sort((a, b) => b.richness - a.richness || (a.distance_m ?? 0) - (b.distance_m ?? 0))
        .map(rowToVenue)
        .filter((v): v is Venue => v !== null);
    // Οι ετικέτες cuisine κ.λπ. λείπουν συχνά → αν η κατηγορία δεν βρει τίποτα, όλη η δραστηριότητα
    let venues = category ? pickMany(category, pick) : [];
    if (category && !venues.length) {
      // Σπάνιες κατηγορίες (π.χ. μέγαρα μουσικής) → δεύτερη προσπάθεια σε διπλάσια ακτίνα πριν το fallback
      const wide = await this.near(center, radiusM * 2, 'venue', prefilterOf(osmFiltersFor(category)));
      venues = pickMany(category, (filters) =>
        wide
          .filter((r) => matchesAny(r.tags ?? {}, filters))
          .sort((a, b) => (a.distance_m ?? 0) - (b.distance_m ?? 0))
          .map(rowToVenue)
          .filter((v): v is Venue => v !== null),
      );
    }
    if (!venues.length) venues = pick(ACTIVITY_OSM[activity]);
    venues = venues.slice(0, max);
    await Promise.all(venues.map((v) => this.cache.set(`venue:${v.id}`, v, 24 * 60 * 60)));
    return venues;
  }

  async getVenue(placeId: string): Promise<Venue | null> {
    if (!/^osm:(node|way|relation)\/\d+$/.test(placeId)) return null;
    const hit = await this.cache.get<Venue>(`venue:${placeId}`);
    if (hit) return hit;
    const rows = await this.rpc<PlaceRow[]>('place_by_id', { p_id: placeId }).catch(() => []);
    return rows[0] ? rowToVenue(rows[0]) : null;
  }

  async searchParking(center: LatLng, radiusM: number): Promise<ParkingOption[]> {
    const rows = await this.near(center, radiusM, 'parking').catch(() => []);
    return (
      rows
        .filter((r) => r.tags?.access !== 'private' && r.tags?.access !== 'customers')
        // Τα 5 πιο κοντινά (η βάση τα δίνει ήδη κατά απόσταση)
        .slice(0, 5)
        .map((r) => {
          const loc = { lat: r.lat, lng: r.lng };
          return {
            id: r.id,
            name: r.name ?? parkingLabel(r.tags ?? {}),
            location: loc,
            walkMin: walkMinutes(center, loc),
            kind: parkingKind(r.tags ?? {}),
            source: 'osm' as const,
          };
        })
    );
  }

  /**
   * Μαγαζιά & περιοχές από τη βάση (γρήγορα, με greeklish) + διευθύνσεις από τον geocoder.
   * Αν γράφεις αριθμό («Ερμού 10») πρώτα οι διευθύνσεις. Ο geocoder έχει όριο χρόνου· αν πέσει η βάση → μόνο geocoder.
   */
  async autocomplete(input: string, bias: LatLng, sessionToken?: string): Promise<PlaceSuggestion[]> {
    const q = input.trim();
    const started = Date.now();
    const geoCall = this.geocoder.autocomplete(q, bias, sessionToken);
    geoCall.catch(() => undefined);
    const key = `db:search:v1:${plainKey(q)}:${geoKey(bias.lat, bias.lng)}`;
    const db = cached(this.cache, key, 60 * 60, () => this.rpc<SearchRow[]>('search_osm_places', { p_q: q, p_lat: bias.lat, p_lng: bias.lng, p_limit: 8 }))
      .then((rows) => rows.map(searchRowToSuggestion).filter((s): s is PlaceSuggestion => s !== null))
      .catch(() => null);
    const ours = await db;
    const wait = ours?.length && !/\d/.test(q) ? GEOCODER_EXTRA_MS : Math.max(0, GEOCODER_TIMEOUT_MS - (Date.now() - started));
    const theirs = await withTimeout(geoCall, wait, [] as PlaceSuggestion[]);
    if (!ours) return theirs;
    // Από τον geocoder: διευθύνσεις πάντα· περιοχές μόνο αν δεν τις έχουμε ήδη· «μέρη» όχι (τα μαγαζιά τα δίνει η βάση)
    const names = new Set(ours.map((s) => plainKey(s.mainText)));
    const extra = theirs.filter((s) => (s.kind ?? 'address') === 'address' || (s.kind === 'area' && !names.has(plainKey(s.mainText))));
    const merged = /\d/.test(q) ? [...extra, ...ours] : [...ours, ...extra];
    return merged.slice(0, 10);
  }
  async resolvePlace(placeId: string, sessionToken?: string): Promise<ResolvedPlace | null> {
    if (!/^osm:(node|way|relation)\/\d+$/.test(placeId)) return this.geocoder.resolvePlace(placeId, sessionToken);
    const rows = await this.rpc<PlaceRow[]>('place_by_id', { p_id: placeId });
    const r = rows[0];
    if (!r) return null;
    const v = rowToVenue(r);
    const name = v?.name ?? r.tags?.['name:el'] ?? r.name ?? r.tags?.name ?? '';
    const location = { lat: r.lat, lng: r.lng };
    return { placeId, name, address: v?.address ? `${name}, ${v.address}` : name, location };
  }
  reverse(location: LatLng) {
    return this.geocoder.reverse(location);
  }
}
