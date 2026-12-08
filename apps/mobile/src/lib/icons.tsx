/**
 * Μονόχρωμα εικονίδια αντί για πολύχρωμα emoji.
 * Το AppText μετατρέπει αυτόματα κάθε γνωστό emoji του κειμένου σε εικονίδιο (MaterialCommunityIcons)
 * στο ίδιο χρώμα και μέγεθος με το κείμενο — έτσι κουμπιά, ετικέτες και μεταφράσεις μένουν ως έχουν.
 * Μηνύματα χρηστών (συνομιλία) δεν αλλάζουν: <AppText keepEmoji>.
 */
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Children, isValidElement, type ComponentProps, type ReactNode } from 'react';

export type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];

const EMOJI_ICON: Record<string, IconName> = {
  // Δραστηριότητες
  '📍': 'map-marker-outline',
  '☕': 'coffee-outline',
  '🍽': 'silverware-fork-knife',
  '🛎': 'room-service-outline',
  '🌯': 'food-takeout-box-outline',
  '🎟': 'ticket-outline',
  '🍿': 'popcorn',
  '🎪': 'theater',
  '🍸': 'glass-cocktail',
  '🎬': 'filmstrip',
  '🎭': 'drama-masks',
  '🎲': 'dice-multiple-outline',
  '🎻': 'violin',
  '🎸': 'guitar-electric',
  '🔐': 'lock-outline',
  '🎳': 'bowling',
  '🎱': 'billiards',
  '🕹': 'gamepad-variant-outline',
  '⚽': 'soccer',
  '🏀': 'basketball',
  '🎾': 'tennis',
  '🧗': 'carabiner',
  '🏐': 'volleyball',
  // Κατηγορίες
  '🍕': 'pizza',
  '🥙': 'taco',
  '🍔': 'hamburger',
  '🥘': 'pot-steam-outline',
  '🐟': 'fish',
  '🍝': 'pasta',
  '🍣': 'rice',
  '🥢': 'noodles',
  '🥗': 'leaf',
  '🍷': 'glass-wine',
  '🍺': 'glass-mug-variant',
  '🥃': 'glass-tulip',
  '🎶': 'music-note',
  '🎤': 'microphone-variant',
  '🏛': 'pillar',
  '🧸': 'teddy-bear',
  '🍰': 'cupcake',
  '🍨': 'ice-cream',
  '🍯': 'cookie-outline',
  '🍫': 'candy-outline',
  '🍳': 'egg-fried',
  '🥐': 'food-croissant',
  '🥧': 'cake-variant-outline',
  '🥞': 'food-variant',
  '🥖': 'baguette',
  '🎂': 'cake-variant-outline',
  // Μέσα μετακίνησης
  '🚶': 'walk',
  '🚌': 'bus',
  '🚗': 'car-outline',
  '🏍': 'motorbike',
  '🚲': 'bike',
  '🚕': 'taxi',
  '🚊': 'tram',
  '🚆': 'train',
  '🚎': 'bus-electric',
  '🚐': 'van-passenger',
  // Χρόνος
  '📅': 'calendar-blank-outline',
  '🗓': 'calendar-month-outline',
  '⏱': 'timer-outline',
  '⏳': 'timer-sand',
  '⌛': 'timer-sand-complete',
  '🕘': 'clock-outline',
  '🕒': 'clock-outline',
  '🔁': 'repeat',
  '⏭': 'skip-next-outline',
  '🌙': 'weather-night',
  // Άνθρωποι
  '👥': 'account-multiple-outline',
  '👪': 'account-group-outline',
  '👤': 'account-outline',
  '🤝': 'handshake-outline',
  '👋': 'hand-wave-outline',
  // Μέρη & χάρτης
  '🗺': 'map-outline',
  '🧭': 'compass-outline',
  '⚖': 'scale-balance',
  '🌍': 'earth',
  '🌐': 'web',
  '📏': 'ruler',
  '🛣': 'road-variant',
  // Ενέργειες & κατάσταση
  '✅': 'check-circle-outline',
  '📨': 'email-fast-outline',
  '🎉': 'party-popper',
  '⚠': 'alert-outline',
  '🔖': 'bookmark-outline',
  '⭐': 'star-outline',
  '⚙': 'cog-outline',
  '🗑': 'trash-can-outline',
  '🔍': 'magnify',
  '💬': 'chat-outline',
  '🙈': 'eye-off-outline',
  '📱': 'cellphone',
  '📲': 'cellphone-arrow-down',
  '📞': 'phone-outline',
  '➕': 'plus',
  '✏': 'pencil-outline',
  '💶': 'currency-eur',
  '🎨': 'palette-outline',
  '🅿': 'alpha-p-box-outline',
  '🔒': 'lock-outline',
  '✎': 'pencil-outline',
};

/** Emoji (με προαιρετικό U+FE0F) */
const EMOJI_RE = /([\u{1F170}-\u{1F1FF}\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B50}\u{23E9}-\u{23FA}\u{231A}\u{231B}])\u{FE0F}?/gu;

/** Το εικονίδιο ενός emoji (αν υπάρχει) */
export const iconForEmoji = (emoji: string): IconName | undefined => EMOJI_ICON[emoji.replace(/️/g, '')];

/** Κείμενο χωρίς emoji (π.χ. για ειδοποιήσεις συστήματος / Alert που δεν δείχνουν εικονίδια) */
export const stripEmoji = (s: string) =>
  s
    .replace(EMOJI_RE, '')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();

/** Τα Alert του συστήματος δεν δείχνουν εικονίδια: τα emoji αφαιρούνται (μία φορά, στην εκκίνηση) */
type AlertFn = (title: string, message?: string, buttons?: { text?: string }[], ...rest: unknown[]) => void;
export function stripEmojiFromAlerts(target: object) {
  const t = target as { alert: AlertFn };
  const orig = t.alert.bind(target);
  t.alert = (title, message, buttons, ...rest) =>
    orig(
      stripEmoji(String(title ?? '')),
      typeof message === 'string' ? stripEmoji(message) : message,
      buttons?.map((b) => (typeof b.text === 'string' ? { ...b, text: stripEmoji(b.text) } : b)),
      ...rest,
    );
}

/** Εικονίδια που φαίνονται μικρά δίπλα στο κείμενο και θέλουν λίγο μεγαλύτερο μέγεθος */
const ICON_SCALE: Record<string, number> = { 'alpha-p-box-outline': 1.3 };

function iconizeString(s: string, size: number, keyBase: string, color?: string): ReactNode {
  if (!EMOJI_RE.test(s)) return s;
  EMOJI_RE.lastIndex = 0;
  const out: ReactNode[] = [];
  let last = 0;
  let i = 0;
  for (const m of s.matchAll(EMOJI_RE)) {
    const name = iconForEmoji(m[1]!);
    if (!name) continue; // άγνωστο emoji: μένει όπως είναι
    if (m.index! > last) out.push(s.slice(last, m.index));
    out.push(<MaterialCommunityIcons key={`${keyBase}-${i++}`} name={name} size={Math.round(size * 1.1 * (ICON_SCALE[name] ?? 1))} color={color} />);
    last = m.index! + m[0].length;
  }
  if (last === 0) return s;
  if (last < s.length) out.push(s.slice(last));
  return out;
}

/** Μετατρέπει τα emoji των παιδιών-κειμένων σε μονόχρωμα εικονίδια (ένθετα στο Text) */
/** color: χρώμα εικονιδίων (χωρίς = όπως το κείμενο) */
export function iconize(children: ReactNode, size: number, color?: string): ReactNode {
  if (typeof children === 'string') return iconizeString(children, size, 'e', color);
  if (Array.isArray(children)) {
    return Children.map(children, (ch, idx) => (typeof ch === 'string' ? iconizeString(ch, size, `e${idx}`, color) : isValidElement(ch) ? ch : ch));
  }
  return children;
}
