/**
 * Κατηγορίες ανά δραστηριότητα (π.χ. Φαγητό → πίτσα, σουβλάκι…).
 * Τα ids είναι μοναδικά σε όλες τις δραστηριότητες. Η αντιστοίχιση σε Google/OSM είναι στο API
 * (apps/api/src/providers/categories.ts), τα κείμενα στο i18n της εφαρμογής (category.<id>).
 */
import type { Activity } from './types';

export const ACTIVITY_CATEGORIES = {
  spot: [],
  coffee: [], // χωρίς κατηγορίες: κατευθείαν, χωρίς pop-up
  // Φαγητό σε ομάδες (βλ. CATEGORY_GROUPS): Εστιατόρια / Street food / Πρωινό — και η ομάδα επιλέγεται ολόκληρη
  food: [
    'restaurants',
    'taverna',
    'seafood',
    'italian',
    'asian',
    'sushi',
    'vegetarian',
    'street_food',
    'pizza',
    'souvlaki',
    'burger',
    'breakfast',
    'brunch',
    'bakery',
    'bougatsa',
    'pancakes',
    'pastry',
    'crepes',
    'icecream',
    'loukoumades',
  ],
  drinks: ['cocktail', 'wine', 'bar', 'club'],
  // Θέαμα: ομάδες Σινεμά / Θέατρο
  show: ['cinema', 'indoor', 'summer', 'theater', 'stage', 'standup', 'open_air', 'kids'],
} as const satisfies Record<Activity, readonly string[]>;

export type ActivityCategory = (typeof ACTIVITY_CATEGORIES)[Activity][number];

export const ALL_CATEGORIES = Object.values(ACTIVITY_CATEGORIES).flat() as ActivityCategory[];

export const CATEGORY_EMOJI: Record<ActivityCategory, string> = {
  restaurants: '🛎️',
  street_food: '🌯',
  pizza: '🍕',
  souvlaki: '🥙',
  burger: '🍔',
  taverna: '🥘',
  seafood: '🐟',
  italian: '🍝',
  sushi: '🍣',
  asian: '🥢',
  vegetarian: '🥗',
  cocktail: '🍸',
  wine: '🍷',
  bar: '🥃',
  club: '🎶',
  cinema: '🎬',
  indoor: '🍿',
  theater: '🎭',
  summer: '🌙',
  stage: '🎪',
  standup: '🎤',
  open_air: '🏛️',
  kids: '🧸',
  pastry: '🍰',
  icecream: '🍨',
  loukoumades: '🍯',
  crepes: '🍫',
  brunch: '🍳',
  breakfast: '🥐',
  bougatsa: '🥧',
  pancakes: '🥞',
  bakery: '🥖',
};

export function categoriesFor(activity: Activity): readonly ActivityCategory[] {
  return ACTIVITY_CATEGORIES[activity];
}

/**
 * Ομάδες κατηγοριών (υποκατηγορίες). Η ίδια η ομάδα είναι κι αυτή κατηγορία: «όλα τα εστιατόρια».
 * Κάθε κατηγορία ανήκει το πολύ σε μία ομάδα.
 */
export const CATEGORY_GROUPS: Partial<Record<ActivityCategory, readonly ActivityCategory[]>> = {
  restaurants: ['taverna', 'seafood', 'italian', 'asian', 'sushi', 'vegetarian'],
  street_food: ['pizza', 'souvlaki', 'burger'],
  breakfast: ['brunch', 'bakery', 'bougatsa', 'pancakes', 'pastry', 'crepes', 'icecream', 'loukoumades'],
  cinema: ['indoor', 'summer'],
  theater: ['stage', 'standup', 'open_air', 'kids'],
};

export const isCategoryGroup = (c: ActivityCategory): boolean => c in CATEGORY_GROUPS;

/** Σε ποια ομάδα ανήκει η κατηγορία (undefined = σε καμία, ή είναι η ίδια ομάδα) */
export function groupOf(c: ActivityCategory): ActivityCategory | undefined {
  for (const [g, kids] of Object.entries(CATEGORY_GROUPS)) if (kids?.includes(c)) return g as ActivityCategory;
  return undefined;
}

/** Το πρώτο επίπεδο της δραστηριότητας: ομάδες + όσες κατηγορίες δεν ανήκουν σε ομάδα */
export function topCategoriesFor(activity: Activity): readonly ActivityCategory[] {
  return categoriesFor(activity).filter((c) => !groupOf(c));
}

/**
 * Πολλαπλή επιλογή: οι κατηγορίες αποθηκεύονται/στέλνονται ως ένα κείμενο χωρισμένο με κόμμα,
 * π.χ. 'pizza,sushi'. Μία κατηγορία = σκέτο id (όπως πριν).
 */
export const MAX_CATEGORIES = 10;

/** Επιλογή κατηγοριών όπως αποθηκεύεται/στέλνεται: 'pizza' ή 'pizza,sushi' */
export type CategorySelection = string;

export function parseCategories(value: string | null | undefined): ActivityCategory[] {
  if (!value) return [];
  return [...new Set(value.split(',').map((s) => s.trim()).filter(Boolean))] as ActivityCategory[];
}

export function joinCategories(list: readonly ActivityCategory[]): string | undefined {
  const uniq = [...new Set(list)];
  return uniq.length ? uniq.join(',') : undefined;
}

/** Οι κατηγορίες ανήκουν στη δραστηριότητα; (κενή = «Όλα», πάντα έγκυρη) */
export function isValidCategory(activity: Activity, category: string | null | undefined): boolean {
  if (category == null || category === '') return true;
  const parts = category.split(',');
  if (parts.length > MAX_CATEGORIES) return false;
  const allowed = ACTIVITY_CATEGORIES[activity] as readonly string[];
  return parts.every((p) => allowed.includes(p)) && new Set(parts).size === parts.length;
}
