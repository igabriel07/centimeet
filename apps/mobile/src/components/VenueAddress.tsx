/** Πλήρης διεύθυνση μαγαζιού (οδός, περιοχή, πόλη, ΤΚ) στη γλώσσα της εφαρμογής — βλ. useFullAddress */
import type { LatLng } from '@centimeet/shared';
import type { StyleProp, TextStyle } from 'react-native';
import { useFullAddress } from '@/lib/fullAddress';
import { AppText as Text } from './ui';

export function VenueAddress({
  venue,
  hideIf,
  style,
  numberOfLines,
}: {
  venue: { address?: string; location: LatLng };
  /** Να μη φαίνεται αν είναι ίδια με αυτό (π.χ. το όνομα) */
  hideIf?: string;
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
}) {
  const address = useFullAddress(venue);
  if (!address || address === hideIf) return null;
  return (
    <Text style={style} numberOfLines={numberOfLines}>
      {address}
    </Text>
  );
}
