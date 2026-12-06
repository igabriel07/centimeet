import { describe, expect, it } from 'vitest';
import { CATEGORY_OSM, googleSearchFor, osmFiltersFor, usesTextSearch } from './categories';

describe('πολλαπλή επιλογή κατηγοριών (λίστα με κόμμα)', () => {
  it('Google: μία κατηγορία όπως πριν, πολλές → ένωση τύπων σε ένα Nearby Search', () => {
    expect(googleSearchFor('food', 'pizza')).toEqual({ types: ['pizza_restaurant'] });
    expect(googleSearchFor('food', 'pizza,sushi')).toEqual({ types: ['pizza_restaurant', 'sushi_restaurant', 'japanese_restaurant'] });
    // σουβλάκι = Text Search· μαζί με άλλες αγνοείται ώστε να μείνει ένα φθηνό Nearby Search
    expect(usesTextSearch('food', 'pizza,souvlaki')).toBe(false);
    expect(googleSearchFor('food', 'souvlaki,crepes')).toEqual({ text: 'σουβλάκι' });
    expect(googleSearchFor('food', undefined)).toEqual({ types: ['restaurant'] });
  });
  it('OSM: ένωση φίλτρων χωρίς διπλά', () => {
    expect(osmFiltersFor('pizza,burger')).toEqual([...CATEGORY_OSM.pizza, ...CATEGORY_OSM.burger]);
    expect(osmFiltersFor('cinema,indoor')).toEqual(['[amenity=cinema]', '[amenity=cinema][open_air=yes]', '[amenity=cinema]["cinema:type"~"open_air|outdoor"]']);
  });
  it('Θέαμα: Σινεμά + Θέατρο', () => {
    expect(googleSearchFor('show')).toEqual({ types: ['movie_theater', 'performing_arts_theater'] });
    expect(osmFiltersFor('theater')).toContain('[amenity=theatre]');
  });
});
