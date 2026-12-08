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
  play: { types: ['bowling_alley', 'amusement_center'] },
  sport: { types: ['sports_complex', 'athletic_field', 'sports_club'] },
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
  open_air: { text: 'θερινό θέατρο' },
  kids: { text: 'παιδικό θέατρο' },
  // μουσική
  concert_halls: { text: 'μέγαρο μουσικής' },
  live_party: { text: 'live music venue' },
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
  // παιχνίδι
  escape_room: { text: 'escape room' },
  bowling: { types: ['bowling_alley'] },
  billiards: { text: 'μπιλιάρδο' },
  games: { types: ['amusement_center'] },
  // άθληση
  football: { text: 'γήπεδο ποδοσφαίρου 5x5' },
  basketball: { text: 'γήπεδο μπάσκετ' },
  tennis: { text: 'tennis padel' },
  climbing: { text: 'climbing gym' },
  beach_volley: { text: 'beach volley' },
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

/** Γήπεδο ή αθλητικό κέντρο (όχι π.χ. σχολείο με ετικέτα sport) */
const FIELD = '[leisure~"^(pitch|sports_centre)$"]';
/** Μουσική. Τα μέγαρα είναι συνήθως «θέατρο» με είδος φιλαρμονική/αίθουσα συναυλιών. Live & Party: πολυχώροι
 *  (Κύτταρο, Floyd = music_venue · Block 33, Gagarin = nightclub) και μπαρ με ζωντανή μουσική. */
const MUSIC_OSM = {
  concert_halls: [
    '[amenity=concert_hall]',
    '[amenity=theatre]["theatre:genre"~"philharmonic|concert|opera|music"]',
    '[amenity=theatre]["theatre:type"~"concert_hall"]',
    // π.χ. το Μέγαρο Μουσικής Θεσσαλονίκης είναι σκέτο «θέατρο» στο OSM
    '[amenity=theatre][name~"Μέγαρο Μουσικής|ΜΕΓΑΡΟ ΜΟΥΣΙΚΗΣ|[Cc]oncert [Hh]all"]',
  ],
  // Πρώτη συνθήκη πάντα «κλειδί=τιμή» (προ-φίλτρο της βάσης, βλ. prefilterOf)
  live_party: ['[amenity=music_venue]', '[amenity=nightclub]', '[live_music=yes][amenity~"^(bar|pub|cafe|music_venue|nightclub)$"]'],
};
const PLAY_OSM = {
  escape_room: ['[leisure=escape_game]'],
  bowling: ['[leisure=bowling_alley]', '[sport~"^(bowling|10pin|9pin)$"]'],
  billiards: ['[sport~"billiards|snooker|^pool$"]'],
  // arcade, karting, paintball/airsoft, mini golf, trampoline
  games: ['[leisure=amusement_arcade]', '[leisure=miniature_golf]', '[leisure=trampoline_park]', '[sport~"karting|paintball|airsoft"]'],
};
const SPORT_OSM = {
  football: [`${FIELD}[sport~"soccer"]`],
  basketball: [`${FIELD}[sport~"basketball"]`],
  // τένις & padel (όχι επιτραπέζιο)
  tennis: [`${FIELD}[sport~"(^|;)(tennis|padel)(;|$)"]`, '[sport~"^padel$"]'],
  climbing: ['[sport=climbing][leisure~"^(sports_centre|fitness_centre|pitch)$"]'],
  beach_volley: ['[sport~"beachvolleyball|beach_volleyball"]'],
};

export const ACTIVITY_OSM: Record<VenueActivity, string[]> = {
  coffee: ['[amenity=cafe]'],
  food: ['[amenity=restaurant]', '[amenity=fast_food]'],
  drinks: ['[amenity=bar]', '[amenity=pub]'],
  show: ['[amenity=cinema]', '[amenity=theatre]', ...MUSIC_OSM.concert_halls, ...MUSIC_OSM.live_party],
  play: [...PLAY_OSM.escape_room, ...PLAY_OSM.bowling, ...PLAY_OSM.billiards, ...PLAY_OSM.games],
  sport: [...SPORT_OSM.football, ...SPORT_OSM.basketball, ...SPORT_OSM.tennis, ...SPORT_OSM.climbing, ...SPORT_OSM.beach_volley],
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
  ...PLAY_OSM,
  ...SPORT_OSM,
  ...MUSIC_OSM,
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
