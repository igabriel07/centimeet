// «Διαλέγω εγώ το μέρος»: ο διοργανωτής ορίζει το μαγαζί/σημείο από πριν — κανείς δεν δηλώνει αφετηρία.
import { z } from 'zod';
import { isValidCategory } from './categories';
import { CategorySelectionSchema } from './schemas';
import { bayesianRating } from './fairness';
import { ACTIVITIES, CITIES, type Venue } from './types';

/** fair = δίκαιο σημείο · fixed = διαλέγω εγώ το μέρος · none = χωρίς μέρος (απλώς συνάντηση) */
export const PLACE_MODES = ['fair', 'fixed', 'none'] as const;
export type PlaceMode = (typeof PLACE_MODES)[number];

/** GET /v1/places/popular */
export const PopularVenuesRequestSchema = z
  .object({
    city: z.enum(CITIES),
    activity: z.enum(ACTIVITIES).exclude(['spot']),
    category: CategorySelectionSchema.optional(),
  })
  .refine((r) => isValidCategory(r.activity, r.category), { message: 'category does not belong to activity', path: ['category'] });
export type PopularVenuesRequest = z.infer<typeof PopularVenuesRequestSchema>;
export type PopularVenuesResponse = { venues: Venue[] };

/** GET /v1/places/nearby — μαγαζιά της κατηγορίας γύρω από ένα σημείο (π.χ. περιοχή που αναζήτησες) */
export const NearbyVenuesRequestSchema = z
  .object({
    city: z.enum(CITIES),
    activity: z.enum(ACTIVITIES).exclude(['spot']),
    category: CategorySelectionSchema.optional(),
    lat: z.coerce.number().min(-90).max(90),
    lng: z.coerce.number().min(-180).max(180),
  })
  .refine((r) => isValidCategory(r.activity, r.category), { message: 'category does not belong to activity', path: ['category'] });
export type NearbyVenuesRequest = z.infer<typeof NearbyVenuesRequestSchema>;
/** Ακτίνα για «μαγαζιά της περιοχής» */
export const NEARBY_RADIUS_M = 1200;

/** Πόσα δημοφιλή δείχνουμε */
/** Λίστα «Διαλέγω εγώ»: αρκετά για λίστα + αναζήτηση + χάρτη (με OSM δεν κοστίζει τίποτα) */
export const POPULAR_MAX = 60;
/** «Μαγαζιά της περιοχής» (π.χ. Καλλιθέα ή «αναζήτηση σε αυτή την περιοχή» στον χάρτη): όλα όσα υπάρχουν, ως τόσα */
export const NEARBY_MAX = 200;

/** Δημοφιλή = υψηλή βαθμολογία ΚΑΙ πολλές κριτικές (bayesian), μόνο ανοιχτά μαγαζιά, χωρίς διπλά */
export function rankPopular(venues: Venue[], max = POPULAR_MAX): Venue[] {
  const seen = new Set<string>();
  return venues
    .filter((v) => (!v.businessStatus || v.businessStatus === 'OPERATIONAL') && !seen.has(v.id) && seen.add(v.id))
    .sort((a, b) => bayesianRating(b.rating, b.ratingCount) - bayesianRating(a.rating, a.ratingCount))
    .slice(0, max);
}

/** Το μέρος που αποθηκεύεται στην έξοδο (outings.chosen_venue) */
export const FixedVenueSchema = z.object({
  id: z.string().max(300).optional(),
  name: z.string().min(1).max(200),
  address: z.string().max(300).optional(),
  location: z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }),
  rating: z.number().optional(),
  ratingCount: z.number().optional(),
});
export type FixedVenue = z.infer<typeof FixedVenueSchema>;
