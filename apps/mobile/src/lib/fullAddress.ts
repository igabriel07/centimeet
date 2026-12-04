/**
 * 📍 Πλήρης διεύθυνση μαγαζιού: «Οδός αρ., Περιοχή, Πόλη ΤΚ».
 * Τα μαγαζιά του OpenStreetMap έχουν συχνά μόνο οδό → τα υπόλοιπα από reverse geocoding (μόνο για όσα φαίνονται,
 * με cache). Στα αγγλικά: με λατινικούς χαρακτήρες (και για ό,τι είναι ήδη αποθηκευμένο στα ελληνικά).
 */
import { coreCityLabel, hasPostcode, joinAddress, localizeText, type LatLng, type ResolvedPlace } from '@centimeet/shared';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { api } from './api';

type WithAddress = { address?: string; location: LatLng };

const revKey = (loc: LatLng, en: boolean) => ['rev-addr', loc.lat.toFixed(5), loc.lng.toFixed(5), en] as const;

function compose(v: WithAddress, r: ResolvedPlace | null | undefined): string | undefined {
  const p = r?.parts;
  if (!p) return v.address;
  const street = v.address?.split(',')[0]?.trim() || p.street;
  // Χωρίς πόλη από τον geocoder: μόνο κοντά στο κέντρο (όχι για προάστια) → η πόλη της εφαρμογής
  const city = p.city ?? coreCityLabel(v.location);
  return joinAddress({ street, area: p.area, city, postcode: p.postcode }) || v.address;
}

/** Μία φορά (π.χ. την ώρα της επιλογής, για να αποθηκευτεί πλήρης) */
export async function fullAddressOf(v: WithAddress): Promise<string | undefined> {
  if (hasPostcode(v.address)) return v.address;
  const r = await api.reverse(v.location).catch(() => null);
  return compose(v, r);
}

/** Στη γλώσσα της εφαρμογής: στα αγγλικά → λατινικοί χαρακτήρες */
export function useLocalized() {
  const { i18n } = useTranslation();
  const en = !!i18n.language?.startsWith('en');
  return <T extends string | undefined>(s: T): T => (en ? (localizeText(s) as T) : s);
}

export function useFullAddress(v: WithAddress | null | undefined): string | undefined {
  const { i18n } = useTranslation();
  const en = !!i18n.language?.startsWith('en');
  const loc = useLocalized();
  const need = !!v && !hasPostcode(v.address);
  const q = useQuery({
    queryKey: v ? revKey(v.location, en) : ['rev-addr', 'none'],
    enabled: need,
    staleTime: Infinity,
    gcTime: 24 * 3600_000,
    queryFn: () => api.reverse(v!.location),
  });
  if (!v) return undefined;
  return loc(need ? compose(v, q.data) : v.address);
}
