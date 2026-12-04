/**
 * «Με τι πάμε;» κλειστό: για κάθε άτομο εκτιμώμενος χρόνος με αυτοκίνητο, ΜΜΜ και με τα πόδια
 * (από την απόσταση — χωρίς εξωτερική υπηρεσία, €0).
 */
import { estimateMinutes, type LatLng, type TransportMode } from '@centimeet/shared';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { ANY_MODE_SHOWN } from '@/store/outing';
import { AppText as Text, useTheme } from './ui';

export const MODE_EMOJI: Record<TransportMode, string> = { car: '🚗', motorbike: '🏍️', transit: '🚌', walk: '🚶', bike: '🚲', taxi: '🚕' };

export function modeTimes(from: LatLng, to: LatLng) {
  return ANY_MODE_SHOWN.map((m) => ({ mode: m, min: Math.max(1, Math.round(estimateMinutes(from, to, m).durationMin)) }));
}

/** «🚗 ~8′ · 🚌 ~15′ · 🚶 ~32′» */
export function modeTimesText(from: LatLng, to: LatLng) {
  return modeTimes(from, to)
    .map((x) => `${MODE_EMOJI[x.mode]} ~${x.min}′`)
    .join('  ·  ');
}

/** Λίστα «Όνομα: 🚗 ~8′ · 🚌 ~15′ · 🚶 ~32′» για όσους έχουν αφετηρία */
export function ModeEstimates({ people, to, max = 6 }: { people: { id: string; name: string; origin?: LatLng }[]; to: LatLng; max?: number }) {
  const { t } = useTranslation();
  const c = useTheme();
  const list = people.filter((p) => p.origin).slice(0, max);
  if (!list.length) return null;
  return (
    <View style={{ marginTop: 6, gap: 2 }} accessibilityLabel={t('wizard.anyModeTimes')}>
      {list.map((p) => (
        <Text key={p.id} style={{ color: c.text, fontSize: 13 }} numberOfLines={1}>
          {list.length > 1 || people.length > 1 ? <Text style={{ color: c.muted, fontSize: 13 }}>{p.name || t('wizard.me')}: </Text> : null}
          {modeTimesText(p.origin!, to)}
        </Text>
      ))}
    </View>
  );
}
