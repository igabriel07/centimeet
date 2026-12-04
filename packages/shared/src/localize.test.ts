import { describe, expect, it } from 'vitest';
import { hasPostcode, joinAddress, latinize, localizeDeep, localizeText } from './localize';

describe('latinize', () => {
  it('μεταγράφει ελληνικά → λατινικά', () => {
    expect(latinize('Ερμού 84')).toBe('Ermou 84');
    expect(latinize('Κολωνάκι')).toBe('Kolonaki');
    expect(latinize('Ευαγγελιστρίας')).toBe('Evangelistrias');
    expect(latinize('Αυτοκράτορα')).toBe('Aftokratora');
    expect(latinize('Μπενάκη')).toBe('Benaki');
    expect(latinize('Θησείο')).toBe('Thiseio');
    expect(latinize('ΚΟΛΩΝΑΚΙ')).toBe('KOLONAKI');
    expect(latinize('Coffee Island')).toBe('Coffee Island');
  });

  it('γνωστά ονόματα και ΤΚ', () => {
    expect(localizeText('Ερμού 84, Κολωνάκι, Αθήνα 106 73')).toBe('Ermou 84, Kolonaki, Athens 106 73');
    expect(localizeText('Θεσσαλονίκη')).toBe('Thessaloniki');
  });

  it('localizeDeep: μαγαζιά (nameEn πρώτα), περιοχές, προτάσεις', () => {
    const r = localizeDeep({
      venues: [
        { id: '1', name: 'Γρηγόρης', nameEn: "Gregory's", address: 'Εγνατία 150', location: { lat: 1, lng: 2 } },
        { id: '2', name: 'Αγαπητός', location: { lat: 1, lng: 2 } },
      ],
      areas: [{ id: 'a', label: 'Σύνταγμα', center: { lat: 1, lng: 2 } }],
      suggestions: [{ placeId: 'p', mainText: 'Κολωνάκι', secondaryText: 'Αθήνα 106 73' }],
    });
    expect(r.venues[0]).toMatchObject({ name: "Gregory's", address: 'Egnatia 150' });
    expect(r.venues[1]!.name).toBe('Agapitos');
    expect(r.areas[0]!.label).toBe('Syntagma');
    expect(r.suggestions[0]).toMatchObject({ mainText: 'Kolonaki', secondaryText: 'Athens 106 73' });
  });
});

describe('διεύθυνση', () => {
  it('joinAddress / hasPostcode', () => {
    expect(joinAddress({ street: 'Ερμού 84', area: 'Κολωνάκι', city: 'Αθήνα', postcode: '106 73' })).toBe('Ερμού 84, Κολωνάκι, Αθήνα 106 73');
    expect(joinAddress({ street: 'Ερμού 84', city: 'Αθήνα' })).toBe('Ερμού 84, Αθήνα');
    expect(joinAddress({ street: 'Κοραή 6', city: 'Αθήνα', postcode: '10564' })).toBe('Κοραή 6, Αθήνα 105 64');
    expect(hasPostcode('Αθήνα 106 73')).toBe(true);
    expect(hasPostcode('Ερμού 84')).toBe(false);
  });
});
