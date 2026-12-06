import { describe, expect, it } from 'vitest';
import { MemoryCache } from '../lib/cache';
import { CATEGORY_OSM, ACTIVITY_OSM } from './categories';
import { MockProvider } from './mock';
import { DbPlaces, rowToVenue, type PlaceRow } from './osmDb';
import { matchesAny, matchesFilter, parseFilter } from './osmFilter';
import { loadEnv } from '../env';
import { buildProviders } from '../server';
import { MemoryUsageStore } from '../lib/usage';

describe('osmFilter (σύνταξη Overpass πάνω σε ετικέτες)', () => {
  it('ακριβής τιμή και regex', () => {
    expect(matchesFilter({ amenity: 'cafe' }, '[amenity=cafe]')).toBe(true);
    expect(matchesFilter({ amenity: 'bar' }, '[amenity=cafe]')).toBe(false);
    expect(matchesFilter({ amenity: 'fast_food', cuisine: 'pizza;burger' }, '[amenity~"^(restaurant|fast_food)$"][cuisine~"pizza"]')).toBe(true);
    expect(matchesFilter({ amenity: 'restaurant' }, '[amenity=restaurant][cuisine~"pizza"]')).toBe(false); // λείπει το κλειδί
  });
  it('κλειδιά σε εισαγωγικά και [] μέσα σε regex', () => {
    expect(matchesFilter({ amenity: 'cafe', 'diet:vegan': 'only' }, '[amenity=cafe]["diet:vegan"~"yes|only"]')).toBe(true);
    expect(matchesFilter({ amenity: 'nightclub', name: 'Athens Comedy Club' }, '[amenity=nightclub][name~"[Cc]omedy"]')).toBe(true);
    // αρνητικό regex: ταιριάζει όταν η τιμή δεν ταιριάζει ή λείπει το κλειδί
    expect(matchesFilter({ amenity: 'restaurant', cuisine: 'greek' }, '[amenity=restaurant][cuisine!~"pizza|burger"]')).toBe(true);
    expect(matchesFilter({ amenity: 'restaurant' }, '[amenity=restaurant][cuisine!~"pizza|burger"]')).toBe(true);
    expect(matchesFilter({ amenity: 'restaurant', cuisine: 'burger' }, '[amenity=restaurant][cuisine!~"pizza|burger"]')).toBe(false);
  });
  it('όλα τα φίλτρα των κατηγοριών διαβάζονται', () => {
    for (const fs of [...Object.values(ACTIVITY_OSM), ...Object.values(CATEGORY_OSM)]) {
      for (const f of fs) expect(parseFilter(f), f).not.toBeNull();
    }
  });
  it('χαλασμένο φίλτρο → δεν ταιριάζει τίποτα', () => {
    expect(matchesAny({ amenity: 'cafe' }, ['amenity=cafe', '[amenity'])).toBe(false);
  });
});

const row = (id: number, tags: Record<string, string>, extra: Partial<PlaceRow> = {}): PlaceRow => ({
  id: `osm:node/${id}`,
  name: tags.name ?? null,
  lat: 37.97 + id / 10000,
  lng: 23.73,
  tags,
  richness: 0,
  distance_m: id * 10,
  ...extra,
});

function fakeDb(rows: PlaceRow[]) {
  const calls: { fn: string; body: Record<string, unknown> }[] = [];
  const fetchImpl = (async (url: string, init: RequestInit) => {
    const fn = String(url).split('/rpc/')[1]!;
    const body = JSON.parse(String(init.body));
    calls.push({ fn, body });
    if (fn === 'place_by_id') return new Response(JSON.stringify(rows.filter((r) => r.id === body.p_id)));
    const kind = body.p_kind;
    return new Response(JSON.stringify(rows.filter((r) => (kind === 'parking' ? r.tags.amenity === 'parking' : r.tags.amenity !== 'parking'))));
  }) as unknown as typeof fetch;
  return { calls, fetchImpl };
}

describe('DbPlaces (πίνακας osm_places)', () => {
  const rows = [
    row(1, { name: 'Καφέ Α', amenity: 'cafe' }),
    row(2, { name: 'Πιτσαρία Β', amenity: 'restaurant', cuisine: 'pizza' }, { richness: 2 }),
    row(3, { name: 'Ταβέρνα Γ', amenity: 'restaurant', cuisine: 'greek' }),
    row(4, { amenity: 'restaurant' }), // χωρίς όνομα → εκτός
    row(5, { amenity: 'parking', access: 'yes', fee: 'no' }),
    row(6, { amenity: 'parking', access: 'private' }),
  ];

  it('μαγαζιά δραστηριότητας: πρώτα τα «πλήρη», μετά τα κοντινά· χωρίς ανώνυμα', async () => {
    const { fetchImpl, calls } = fakeDb(rows);
    const p = new DbPlaces('http://db', 'sb_secret_x', new MemoryCache(), new MockProvider(), fetchImpl);
    const v = await p.searchVenues({ lat: 37.97, lng: 23.73 }, 'food', 1000, 10);
    expect(v.map((x) => x.name)).toEqual(['Πιτσαρία Β', 'Ταβέρνα Γ']);
    expect(v[0]).toMatchObject({ source: 'osm', fromOsm: true });
    expect(calls[0]).toMatchObject({ fn: 'places_near', body: { p_kind: 'venue', p_radius_m: 1000 } });
  });

  it('κατηγορία (πίτσα)· αν δεν βρει τίποτα → όλη η δραστηριότητα', async () => {
    const { fetchImpl } = fakeDb(rows);
    const p = new DbPlaces('http://db', 'k', new MemoryCache(), new MockProvider(), fetchImpl);
    expect((await p.searchVenues({ lat: 37.97, lng: 23.73 }, 'food', 1000, 10, 'pizza')).map((x) => x.name)).toEqual(['Πιτσαρία Β']);
    expect((await p.searchVenues({ lat: 37.97, lng: 23.73 }, 'food', 1000, 10, 'sushi')).length).toBe(2);
  });

  it('ίδια περιοχή → μία κλήση στη βάση (cache)· getVenue από την cache', async () => {
    const { fetchImpl, calls } = fakeDb(rows);
    const p = new DbPlaces('http://db', 'k', new MemoryCache(), new MockProvider(), fetchImpl);
    await p.searchVenues({ lat: 37.97, lng: 23.73 }, 'coffee', 1000, 10);
    await p.searchVenues({ lat: 37.97, lng: 23.73 }, 'food', 1000, 10);
    expect(calls.filter((c) => c.fn === 'places_near').length).toBe(1);
    expect((await p.getVenue('osm:node/1'))?.name).toBe('Καφέ Α');
    expect(calls.some((c) => c.fn === 'place_by_id')).toBe(false);
  });

  it('getVenue: άγνωστο id από τη βάση · μη-OSM id → null χωρίς κλήση', async () => {
    const { fetchImpl, calls } = fakeDb(rows);
    const p = new DbPlaces('http://db', 'k', new MemoryCache(), new MockProvider(), fetchImpl);
    expect((await p.getVenue('osm:node/3'))?.name).toBe('Ταβέρνα Γ');
    expect(await p.getVenue('ChIJ_google_id')).toBeNull();
    expect(calls.filter((c) => c.fn === 'place_by_id').length).toBe(1);
  });

  it('parking: όχι τα ιδιωτικά', async () => {
    const { fetchImpl } = fakeDb(rows);
    const p = new DbPlaces('http://db', 'k', new MemoryCache(), new MockProvider(), fetchImpl);
    const pk = await p.searchParking({ lat: 37.97, lng: 23.73 }, 400);
    expect(pk.map((x) => x.id)).toEqual(['osm:node/5']);
    expect(pk[0]).toMatchObject({ kind: 'public', source: 'osm' });
  });

  it('η βάση δεν απαντά → σφάλμα (όχι κενό που θα έμενε στην cache)', async () => {
    const fetchImpl = (async () => new Response('down', { status: 503 })) as unknown as typeof fetch;
    const p = new DbPlaces('http://db', 'k', new MemoryCache(), new MockProvider(), fetchImpl);
    await expect(p.searchVenues({ lat: 37.97, lng: 23.73 }, 'coffee', 1000, 10)).rejects.toThrow();
  });

  it('rowToVenue: ελληνικό όνομα + διεύθυνση', () => {
    expect(rowToVenue(row(9, { name: 'Cafe', 'name:el': 'Καφέ', 'addr:street': 'Ερμού', 'addr:housenumber': '5' }))).toMatchObject({
      name: 'Καφέ',
      address: 'Ερμού 5',
    });
  });
});

describe('v1.0 χωρίς Google: ROUTING_PROVIDER=estimate + VENUES_PROVIDER=db', () => {
  const base = {
    USE_MOCK_PROVIDERS: 'false',
    ROUTING_PROVIDER: 'estimate',
    VENUES_PROVIDER: 'db',
    GEOCODER: 'mock',
    SUPABASE_URL: 'http://db',
    SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_x',
  };
  it('χωρίς κλειδί Google ξεκινά και δεν χρησιμοποιεί Google', async () => {
    const env = loadEnv(base as NodeJS.ProcessEnv);
    const calls: string[] = [];
    const fetchImpl = (async (url: string) => {
      calls.push(String(url));
      return new Response('[]');
    }) as unknown as typeof fetch;
    const { providers } = buildProviders(env, new MemoryCache(), new MemoryUsageStore(), () => {}, fetchImpl);
    expect(providers.places).toBeInstanceOf(DbPlaces);
    const m = await providers.routing.matrix([{ lat: 37.97, lng: 23.73 }], [{ lat: 37.98, lng: 23.74 }], 'car');
    expect(m[0]![0]).toMatchObject({ estimated: true });
    await providers.places.searchVenues({ lat: 37.97, lng: 23.73 }, 'coffee', 800, 5);
    expect(calls.every((u) => u.startsWith('http://db/'))).toBe(true);
  });
  it('db χωρίς κλειδί Supabase → σφάλμα εκκίνησης', () => {
    expect(() => loadEnv({ ...base, SUPABASE_SERVICE_ROLE_KEY: '' } as NodeJS.ProcessEnv)).toThrow(/osm_places/);
  });
});
