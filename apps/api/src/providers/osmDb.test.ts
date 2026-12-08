import { describe, expect, it, vi } from 'vitest';
import type { PlaceSuggestion } from '@centimeet/shared';
import { MemoryCache } from '../lib/cache';
import { CATEGORY_OSM, ACTIVITY_OSM } from './categories';
import { MockProvider } from './mock';
import { DbPlaces, GEOCODER_TIMEOUT_MS, rowToVenue, type PlaceRow, type SearchRow } from './osmDb';
import { matchesAny, matchesFilter, parseFilter, prefilterOf } from './osmFilter';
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
  it('προ-φίλτρο για τη βάση: κλειδί=τιμή ή «υπάρχει το κλειδί»', () => {
    expect(prefilterOf(['[amenity=cinema]', '[amenity=theatre]'])).toEqual([
      { k: 'amenity', v: 'cinema' },
      { k: 'amenity', v: 'theatre' },
    ]);
    expect(prefilterOf(ACTIVITY_OSM.sport)).toEqual([{ k: 'leisure' }, { k: 'sport' }]);
    expect(prefilterOf(['[amenity'])).toBeNull();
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
    await p.searchVenues({ lat: 37.97, lng: 23.73 }, 'coffee', 1000, 5);
    expect(calls.filter((c) => c.fn === 'places_near').length).toBe(1);
    // Προ-φίλτρο στη βάση: μόνο καφέ (όχι τα 1.500 πιο κοντινά μέρη κάθε είδους)
    expect(calls[0]!.body.p_any).toEqual([{ k: 'amenity', v: 'cafe' }]);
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

describe('DbPlaces: αναζήτηση (μαγαζιά & περιοχές από τη βάση + διευθύνσεις από geocoder)', () => {
  const bias = { lat: 37.9755, lng: 23.7348 };
  const dbRows: SearchRow[] = [
    { ...row(1, { name: 'Κουκάκι', place: 'suburb' }), kind: 'area', score: 1.8 },
    { ...row(2, { name: 'Ikura', amenity: 'restaurant', 'addr:street': 'Βεΐκου', 'addr:housenumber': '3' }), kind: 'venue', score: 1.6 },
  ];
  const geocoder = (out: PlaceSuggestion[], delayMs = 0) =>
    ({
      autocomplete: () => new Promise<PlaceSuggestion[]>((r) => setTimeout(() => r(out), delayMs)),
      resolvePlace: async (id: string) => ({ placeId: id, name: 'geo', location: bias }),
      reverse: async () => null,
    }) as unknown as MockProvider;
  const dbFetch = (rows: unknown[] | 'down') =>
    (async (url: string, init: RequestInit) => {
      if (rows === 'down') return new Response('down', { status: 503 });
      const fn = String(url).split('/rpc/')[1]!;
      const body = JSON.parse(String(init.body));
      if (fn === 'place_by_id') return new Response(JSON.stringify(dbRows.filter((r) => r.id === body.p_id)));
      return new Response(JSON.stringify(rows));
    }) as unknown as typeof fetch;
  const geoResults: PlaceSuggestion[] = [
    { placeId: 'photon:1', mainText: 'Κουκάκι', kind: 'area' },
    { placeId: 'photon:2', mainText: 'Airbnb διαμέρισμα', kind: 'place' },
    { placeId: 'photon:3', mainText: 'Βεΐκου 10', kind: 'address' },
  ];

  it('πρώτα η βάση, μετά οι διευθύνσεις· όχι διπλές περιοχές, όχι «μέρη» του geocoder', async () => {
    const p = new DbPlaces('http://db', 'k', new MemoryCache(), geocoder(geoResults), dbFetch(dbRows));
    const out = await p.autocomplete('koukaki', bias);
    expect(out.map((s) => [s.placeId, s.kind])).toEqual([
      ['osm:node/1', 'area'],
      ['osm:node/2', 'place'],
      ['photon:3', 'address'],
    ]);
    expect(out[1]).toMatchObject({ mainText: 'Ikura', secondaryText: 'Βεΐκου 3' });
  });
  it('με αριθμό («Βεΐκου 10») πρώτα οι διευθύνσεις', async () => {
    const p = new DbPlaces('http://db', 'k', new MemoryCache(), geocoder(geoResults), dbFetch(dbRows));
    expect((await p.autocomplete('Βεΐκου 10', bias))[0]!.placeId).toBe('photon:3');
  });
  it('αργός geocoder → δεν περιμένουμε, μόνο τα δικά μας', async () => {
    vi.useFakeTimers();
    try {
      const p = new DbPlaces('http://db', 'k', new MemoryCache(), geocoder(geoResults, 60_000), dbFetch(dbRows));
      const out = p.autocomplete('ikura', bias);
      await vi.advanceTimersByTimeAsync(GEOCODER_TIMEOUT_MS + 10);
      expect((await out).map((s) => s.placeId)).toEqual(['osm:node/1', 'osm:node/2']);
    } finally {
      vi.useRealTimers();
    }
  });
  it('η βάση πέφτει → μόνο geocoder', async () => {
    const p = new DbPlaces('http://db', 'k', new MemoryCache(), geocoder(geoResults), dbFetch('down'));
    expect(await p.autocomplete('ikura', bias)).toEqual(geoResults);
  });
  it('resolvePlace: osm id από τη βάση, αλλιώς geocoder', async () => {
    const p = new DbPlaces('http://db', 'k', new MemoryCache(), geocoder([]), dbFetch(dbRows));
    expect(await p.resolvePlace('osm:node/2')).toMatchObject({
      placeId: 'osm:node/2',
      name: 'Ikura',
      address: 'Ikura, Βεΐκου 3',
      location: { lat: dbRows[1]!.lat },
    });
    expect(await p.resolvePlace('photon:9')).toMatchObject({ name: 'geo' });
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
