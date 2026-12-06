/**
 * Πώς ψάχνουμε κάθε δραστηριότητα / κατηγορία στο Google και στο OpenStreetMap.
 *
 * Google:
 *  - `types`: Nearby Search με includedTypes (Table A του Places API New) — προτιμάται.
 *  - `text`:  Text Search, για ό,τι δεν έχει δικό του τύπο (σουβλάκι, λουκουμάδες, θερινό σινεμά…).
 *             Χρεώνεται σε άλλο SKU (Text Search Enterprise + Atmosphere, 1.000 δωρεάν/μήνα),
 *             γι' αυτό μετριέται χωριστά (`text_search`).
 * OSM (εφεδρικά, όταν εξαντληθεί το δωρεάν όριο Google): φίλτρα Overpass. Αν μια κατηγορία δεν
 * βρει τίποτα (οι ετικέτες cuisine δεν είναι πάντα συμπληρωμένες), πέφτουμε στη δραστηριότητα.
 */
import { CATEGORY_GROUPS, parseCategories, type ActivityCategory, type VenueActivity } from '@centimeet/shared';

export type GoogleSearch = { types: string[] } | { text: string };

export const ACTIVITY_GOOGLE: Record<VenueActivity, { types: string[] }> = {
  coffee: { types: ['cafe', 'coffee_shop'] },
  food: { types: ['restaurant'] },
  drinks: { types: ['bar', 'pub', 'wine_bar'] },
  show: { types: ['movie_theater', 'performing_arts_theater'] },
};

export const CATEGORY_GOOGLE: Record<ActivityCategory, GoogleSearch> = {
  // ομάδες: ένα Nearby Search με όλους τους τύπους (οι κατηγορίες με Text Search καλύπτονται από γενικούς τύπους)
  restaurants: {
    types: [
      'greek_restaurant',
      'mediterranean_restaurant',
      'seafood_restaurant',
      'italian_restaurant',
      'sushi_restaurant',
      'japanese_restaurant',
      'asian_restaurant',
      'chinese_restaurant',
      'thai_restaurant',
      'indian_restaurant',
      'vietnamese_restaurant',
      'vegetarian_restaurant',
      'vegan_restaurant',
    ],
  },
  street_food: { types: ['pizza_restaurant', 'hamburger_restaurant', 'fast_food_restaurant', 'sandwich_shop'] },
  // φαγητό
  pizza: { types: ['pizza_restaurant'] },
  souvlaki: { text: 'σουβλάκι' },
  burger: { types: ['hamburger_restaurant'] },
  taverna: { types: ['greek_restaurant'] },
  seafood: { types: ['seafood_restaurant'] },
  italian: { types: ['italian_restaurant'] },
  sushi: { types: ['sushi_restaurant', 'japanese_restaurant'] },
  asian: { types: ['asian_restaurant', 'chinese_restaurant', 'thai_restaurant', 'indian_restaurant', 'vietnamese_restaurant'] },
  vegetarian: { types: ['vegetarian_restaurant', 'vegan_restaurant'] },
  // ποτό
  cocktail: { text: 'cocktail bar' },
  wine: { types: ['wine_bar'] },
  bar: { types: ['bar', 'pub'] },
  club: { types: ['night_club'] },
  // σινεμά
  cinema: { types: ['movie_theater'] },
  indoor: { types: ['movie_theater'] },
  summer: { text: 'θερινός κινηματογράφος' },
  // θέατρο
  theater: { types: ['performing_arts_theater'] },
  stage: { types: ['performing_arts_theater'] },
  standup: { text: 'stand up comedy' },
  open_air: { text: 'θερινό θέατρο' },
  kids: { text: 'παιδικό θέατρο' },
  // φαγητό: γλυκά
  pastry: { types: ['dessert_shop', 'confectionery'] },
  icecream: { types: ['ice_cream_shop'] },
  loukoumades: { text: 'λουκουμάδες' },
  crepes: { text: 'κρέπες' },
  // φαγητό: πρωινό / brunch
  brunch: { types: ['brunch_restaurant'] },
  breakfast: { types: ['breakfast_restaurant', 'brunch_restaurant', 'bakery', 'dessert_shop', 'confectionery', 'ice_cream_shop'] },
  bougatsa: { text: 'μπουγάτσα' },
  pancakes: { text: 'pancakes' },
  bakery: { types: ['bakery'] },
};

/**
 * category: μία ή περισσότερες κατηγορίες (λίστα με κόμμα). Πολλές → ένα Nearby Search με όλους τους τύπους·
 * όσες θέλουν Text Search αγνοούνται τότε (αν είναι όλες τέτοιες, χρησιμοποιείται η πρώτη).
 */
export function googleSearchFor(activity: VenueActivity, category?: string): GoogleSearch {
  const list = parseCategories(category).filter((c) => c in CATEGORY_GOOGLE);
  if (!list.length) return ACTIVITY_GOOGLE[activity];
  if (list.length === 1) return CATEGORY_GOOGLE[list[0]!];
  const types = [...new Set(list.flatMap((c) => ('types' in CATEGORY_GOOGLE[c] ? (CATEGORY_GOOGLE[c] as { types: string[] }).types : [])))];
  return types.length ? { types: types.slice(0, 50) } : CATEGORY_GOOGLE[list[0]!];
}

export const usesTextSearch = (activity: VenueActivity, category?: string) => 'text' in googleSearchFor(activity, category);

export const ACTIVITY_OSM: Record<VenueActivity, string[]> = {
  coffee: ['[amenity=cafe]'],
  food: ['[amenity=restaurant]', '[amenity=fast_food]'],
  drinks: ['[amenity=bar]', '[amenity=pub]'],
  show: ['[amenity=cinema]', '[amenity=theatre]'],
};

const EAT = '[amenity~"^(restaurant|fast_food)$"]';
const CAFE_OR_EAT = '[amenity~"^(cafe|restaurant|fast_food)$"]';

type GroupId = 'restaurants' | 'street_food' | 'breakfast' | 'cinema' | 'theater';
const LEAF_OSM: Omit<Record<ActivityCategory, string[]>, GroupId> = {
  pizza: [`${EAT}[cuisine~"pizza"]`],
  souvlaki: [`${EAT}[cuisine~"souvlaki|kebab|gyros|grill"]`],
  burger: [`${EAT}[cuisine~"burger"]`],
  taverna: ['[amenity=restaurant][cuisine~"greek|taverna|meze"]'],
  seafood: [`${EAT}[cuisine~"seafood|fish"]`],
  italian: [`${EAT}[cuisine~"italian|pasta"]`],
  sushi: [`${EAT}[cuisine~"sushi|japanese"]`],
  asian: [`${EAT}[cuisine~"asian|chinese|thai|vietnamese|indian|korean"]`],
  vegetarian: [`${CAFE_OR_EAT}["diet:vegetarian"~"yes|only"]`, `${CAFE_OR_EAT}["diet:vegan"~"yes|only"]`],
  cocktail: ['[amenity=bar]["drink:cocktail"~"yes|served"]', '[amenity=bar][cocktails=yes]'],
  wine: ['[amenity~"^(bar|pub)$"]["drink:wine"~"yes|served"]', '[amenity=bar][cuisine~"wine"]'],
  bar: ['[amenity=bar]', '[amenity=pub]'], // και pub, αφού δεν υπάρχει πια «Μπύρα»
  club: ['[amenity=nightclub]'],
  indoor: ['[amenity=cinema]'],
  summer: ['[amenity=cinema][open_air=yes]', '[amenity=cinema]["cinema:type"~"open_air|outdoor"]'],
  stage: ['[amenity=theatre]'],
  standup: ['[amenity=theatre]["theatre:genre"~"comedy|stand_up"]', '[amenity=nightclub][name~"[Cc]omedy"]'],
  open_air: ['[amenity=theatre][open_air=yes]', '[amenity=theatre]["theatre:type"~"amphi|open_air"]'],
  kids: ['[amenity=theatre]["theatre:genre"~"children|puppet"]'],
  pastry: ['[shop=pastry]', '[shop=confectionery]'],
  icecream: ['[amenity=ice_cream]', '[shop=ice_cream]'],
  loukoumades: [`${CAFE_OR_EAT}[cuisine~"loukoumades|donut"]`, '[shop=pastry][name~"ουκουμ"]'],
  crepes: [`${CAFE_OR_EAT}[cuisine~"crepe"]`],
  brunch: ['[amenity~"^(cafe|restaurant)$"][cuisine~"brunch"]'],
  bougatsa: [`${CAFE_OR_EAT}[cuisine~"bougatsa|pie"]`, '[shop~"^(bakery|pastry)$"][name~"πουγάτσ|ΠΟΥΓΑΤΣ"]'],
  pancakes: ['[amenity~"^(cafe|restaurant)$"][cuisine~"pancake|crepe"]'],
  bakery: ['[shop=bakery]'],
};

/** Ομάδα = όλα τα φίλτρα των υποκατηγοριών της (+ δικά της) */
const groupOsm = (g: Exclude<GroupId, 'restaurants'>, own: string[] = []) => [
  ...own,
  ...(CATEGORY_GROUPS[g] ?? []).flatMap((c) => (LEAF_OSM as Record<string, string[]>)[c] ?? []),
];

export const CATEGORY_OSM: Record<ActivityCategory, string[]> = {
  ...LEAF_OSM,
  // Εστιατόρια: μόνο amenity=restaurant (όχι fast food, ούτε όσα απλώς «έχουν και vegetarian»), χωρίς πιτσαρίες/burger/σουβλάκι
  restaurants: ['[amenity=restaurant][cuisine!~"pizza|burger|kebab|souvlaki|gyros|sandwich|chicken|fast_food|coffee|crepe"]'],
  street_food: groupOsm('street_food', ['[amenity=fast_food]']),
  breakfast: groupOsm('breakfast', ['[amenity~"^(cafe|restaurant)$"][cuisine~"breakfast"]']),
  cinema: groupOsm('cinema', ['[amenity=cinema]']),
  theater: groupOsm('theater', ['[amenity=theatre]']),
};

/** Φίλτρα OSM για μία ή περισσότερες κατηγορίες (λίστα με κόμμα) */
export function osmFiltersFor(category: string): string[] {
  return [...new Set(parseCategories(category).flatMap((c) => CATEGORY_OSM[c] ?? []))];
}
