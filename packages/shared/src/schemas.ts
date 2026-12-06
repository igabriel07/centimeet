import { z } from 'zod';
import { isValidCategory, MAX_CATEGORIES } from './categories';
import { ACTIVITIES, CITIES, PLACE_PREFERENCES, TRANSPORT_MODES } from './types';

/**
 * Οι συναντήσεις ΔΕΝ έχουν όριο ατόμων. Αυτό είναι μόνο τεχνικό ταβάνι για ένα αίτημα
 * υπολογισμού διαδρομών στο API (προστασία του server από τεράστια αιτήματα).
 */
export const MAX_ROUTE_PARTICIPANTS = 500;

/** Μία ή περισσότερες κατηγορίες χωρισμένες με κόμμα (π.χ. 'pizza,sushi'). Το αν ανήκουν στη δραστηριότητα ελέγχεται με refine. */
export const CategorySelectionSchema = z
  .string()
  .max(33 * MAX_CATEGORIES)
  .regex(/^[a-z_]{1,32}(,[a-z_]{1,32})*$/);

export const LatLngSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

export const ParticipantSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(60),
  origin: LatLngSchema,
  mode: z.enum(TRANSPORT_MODES),
  /** «Πού θέλεις να πάμε;» — χωρίς = στη μέση */
  preference: z.enum(PLACE_PREFERENCES).optional(),
});

const SuggestRequestBase = z.object({
  city: z.enum(CITIES),
  activity: z.enum(ACTIVITIES),
  /** Κατηγορία της δραστηριότητας (π.χ. 'pizza' για food) — χωρίς = «Όλα» */
  category: CategorySelectionSchema.optional(),
  /** ISO ώρα ΣΥΝΑΝΤΗΣΗΣ (άφιξης στο μαγαζί) – προαιρετική. Χωρίς αυτή = «τώρα». */
  departAt: z.iso.datetime({ offset: true }).optional(),
  /** 1 = μόνος σου («βρες μου μαγαζί»): οι προτάσεις είναι γύρω από την αφετηρία σου */
  participants: z.array(ParticipantSchema).min(1).max(MAX_ROUTE_PARTICIPANTS),
  filters: z
    .object({
      /** Μόνο ανοιχτά την ώρα της συνάντησης (προεπιλογή: true) */
      openNow: z.boolean().optional(),
      minRating: z.number().min(0).max(5).optional(),
      maxPriceLevel: z.number().int().min(0).max(4).optional(),
    })
    .optional(),
});

const categoryMatchesActivity = (r: { activity: (typeof ACTIVITIES)[number]; category?: string }) => isValidCategory(r.activity, r.category);
const categoryIssue = { message: 'category does not belong to activity', path: ['category'] };

export const SuggestRequestSchema = SuggestRequestBase.refine(categoryMatchesActivity, categoryIssue);
export type SuggestRequest = z.infer<typeof SuggestRequestSchema>;

export const VenuePlanRequestSchema = z.object({
  city: z.enum(CITIES),
  departAt: z.iso.datetime({ offset: true }).optional(),
  venueId: z.string().min(1),
  participants: z.array(ParticipantSchema).min(1).max(MAX_ROUTE_PARTICIPANTS),
});
export type VenuePlanRequest = z.infer<typeof VenuePlanRequestSchema>;

export const TravelEstimateSchema = z.object({
  participantId: z.string().min(1),
  durationMin: z.number().min(0).max(24 * 60),
  distanceKm: z.number().min(0).max(1000),
  costEur: z.number().min(0).max(1000),
});

/** «Δες μαγαζιά εδώ» για εναλλακτική περιοχή (οι χρόνοι έρχονται από την αρχική απάντηση) */
export const AreaVenuesRequestSchema = SuggestRequestBase.extend({
  area: z.object({
    id: z.string().min(1).max(64),
    label: z.string().max(80),
    center: LatLngSchema,
    travel: z.array(TravelEstimateSchema).min(1).max(MAX_ROUTE_PARTICIPANTS),
  }),
  /** Μαγαζιά που εμφανίζονται ήδη (να μην ξαναβγούν) */
  excludeIds: z.array(z.string().max(300)).max(100).optional(),
}).refine(categoryMatchesActivity, categoryIssue);
export type AreaVenuesRequest = z.infer<typeof AreaVenuesRequestSchema>;
