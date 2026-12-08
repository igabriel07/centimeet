import { describe, expect, it } from 'vitest';
import { classify, keepTags, toPlace } from '../../scripts/import-osm-places';

describe('εισαγωγή OSM → osm_places', () => {
  it('μαγαζί με όνομα → venue, με τις χρήσιμες ετικέτες μόνο', () => {
    const p = toPlace({
      type: 'node',
      id: 1,
      lat: 37.9755,
      lon: 23.7348,
      tags: { amenity: 'cafe', name: 'Μέση', opening_hours: 'Mo-Su 08:00-24:00', source: 'survey', 'addr:street': 'Ερμού' },
    });
    expect(p).toEqual({
      id: 'osm:node/1',
      kind: 'venue',
      name: 'Μέση',
      lat: 37.9755,
      lng: 23.7348,
      tags: { amenity: 'cafe', name: 'Μέση', opening_hours: 'Mo-Su 08:00-24:00', 'addr:street': 'Ερμού' },
      richness: 1,
    });
  });
  it('way με center · ζαχαροπλαστείο (shop)', () => {
    expect(toPlace({ type: 'way', id: 2, center: { lat: 38, lon: 23 }, tags: { shop: 'pastry', name: 'Γλυκά' } })).toMatchObject({
      id: 'osm:way/2',
      kind: 'venue',
    });
  });
  it('χωρίς όνομα / άσχετο / ιδιωτικό parking → εκτός · δημόσιο parking χωρίς όνομα → μέσα', () => {
    expect(toPlace({ type: 'node', id: 3, lat: 1, lon: 1, tags: { amenity: 'cafe' } })).toBeNull();
    expect(toPlace({ type: 'node', id: 4, lat: 1, lon: 1, tags: { amenity: 'bank', name: 'Τράπεζα' } })).toBeNull();
    expect(toPlace({ type: 'node', id: 5, lat: 1, lon: 1, tags: { amenity: 'parking', access: 'private' } })).toBeNull();
    expect(toPlace({ type: 'node', id: 6, lat: 1, lon: 1, tags: { amenity: 'parking' } })).toMatchObject({ kind: 'parking', name: null });
    expect(toPlace({ type: 'node', id: 7, tags: { amenity: 'cafe', name: 'x' } })).toBeNull();
  });
  it('περιοχή (γειτονιά/πόλη) από node με όνομα → area · όχι ways/άσχετα place', () => {
    expect(toPlace({ type: 'node', id: 8, lat: 37.96, lon: 23.72, tags: { place: 'suburb', name: 'Κουκάκι', 'name:en': 'Koukaki' } })).toMatchObject({
      kind: 'area',
      name: 'Κουκάκι',
      tags: { place: 'suburb', name: 'Κουκάκι', 'name:en': 'Koukaki' },
    });
    expect(toPlace({ type: 'way', id: 9, center: { lat: 1, lon: 1 }, tags: { place: 'suburb', name: 'x' } })).toBeNull();
    expect(toPlace({ type: 'node', id: 10, lat: 1, lon: 1, tags: { place: 'island', name: 'x' } })).toBeNull();
  });
  it('πολύ μεγάλες τιμές ετικετών πετιούνται', () => {
    expect(keepTags({ name: 'a', description: 'x', website: 'h'.repeat(400) })).toEqual({ name: 'a' });
  });
  it('Παιχνίδι & Άθληση: escape room, bowling, μπιλιάρδο, γήπεδα με όνομα', () => {
    expect(classify({ leisure: 'escape_game', name: 'Trapped' }, 'node')).toBe('venue');
    expect(classify({ leisure: 'bowling_alley', name: 'Bowling' }, 'way')).toBe('venue');
    expect(classify({ sport: 'billiards', name: 'Billiards Club' }, 'node')).toBe('venue');
    expect(classify({ leisure: 'pitch', sport: 'soccer', name: 'Γήπεδα 5x5' }, 'way')).toBe('venue');
    expect(classify({ leisure: 'sports_centre', sport: 'tennis;padel', name: 'Όμιλος' }, 'way')).toBe('venue');
    expect(classify({ leisure: 'pitch', sport: 'soccer' }, 'way')).toBeNull(); // χωρίς όνομα (προαύλιο σχολείου)
    expect(classify({ leisure: 'pitch', sport: 'table_tennis', name: 'x' }, 'way')).toBeNull();
    expect(classify({ sport: 'soccer', name: 'Ομάδα' }, 'node')).toBeNull(); // σύλλογος, όχι γήπεδο
    expect(
      toPlace({ type: 'way', id: 11, center: { lat: 38, lon: 23.7 }, tags: { leisure: 'pitch', sport: 'basketball', name: 'Γήπεδο', surface: 'asphalt' } }),
    ).toMatchObject({
      kind: 'venue',
      tags: { leisure: 'pitch', sport: 'basketball', name: 'Γήπεδο' },
    });
  });
});
