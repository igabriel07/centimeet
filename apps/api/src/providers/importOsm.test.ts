import { describe, expect, it } from 'vitest';
import { keepTags, overpassQuery, toPlace } from '../../scripts/import-osm-places';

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
    expect(overpassQuery()).toContain('node["place"~');
  });
  it('πολύ μεγάλες τιμές ετικετών πετιούνται', () => {
    expect(keepTags({ name: 'a', description: 'x', website: 'h'.repeat(400) })).toEqual({ name: 'a' });
  });
  it('ερώτημα: όλη η Ελλάδα ή bbox', () => {
    expect(overpassQuery()).toContain('area["ISO3166-1"="GR"]');
    expect(overpassQuery([37.9, 23.7, 38, 23.8])).toContain('(37.9,23.7,38,23.8)');
  });
});
