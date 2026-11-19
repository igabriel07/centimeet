/**
 * Στρογγυλό εικονίδιο προφίλ: η φωτογραφία (avatar_url) αν υπάρχει,
 * αλλιώς το αρχικό του ονόματος σε κύκλο με σταθερό χρώμα ανά χρήστη.
 */
import { Image, View, type StyleProp, type ViewStyle } from 'react-native';
import { AppText as Text, useTheme } from './ui';

const COLORS = ['#3B6FE0', '#2E9E5B', '#8E44AD', '#E08E0B', '#0FA3B1', '#D6457A', '#5D6D7E', '#7CB342'];

/** Ίδιος χρήστης → πάντα ίδιο χρώμα */
export function avatarColor(seed: string): string {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) | 0;
  return COLORS[Math.abs(h) % COLORS.length]!;
}

export function initialOf(name: string | null | undefined): string {
  const ch = (name ?? '').trim().charAt(0);
  return ch ? ch.toLocaleUpperCase('el-GR') : '?';
}

export function Avatar({
  name,
  url,
  seed,
  size = 44,
  style,
}: {
  name?: string | null;
  url?: string | null;
  /** π.χ. το user_id — για σταθερό χρώμα */
  seed?: string;
  size?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const c = useTheme();
  const base: ViewStyle = { width: size, height: size, borderRadius: size / 2, overflow: 'hidden' };
  if (url) {
    return (
      <View style={[base, { backgroundColor: c.border }, style]}>
        <Image source={{ uri: url }} style={{ width: size, height: size }} accessibilityIgnoresInvertColors />
      </View>
    );
  }
  return (
    <View style={[base, { backgroundColor: avatarColor(seed ?? name ?? '?'), alignItems: 'center', justifyContent: 'center' }, style]}>
      <Text style={{ color: '#fff', fontWeight: '700', fontSize: Math.round(size * 0.42) }}>{initialOf(name)}</Text>
    </View>
  );
}

/** Ομαδική συνομιλία: έως 2 avatars το ένα πάνω στο άλλο */
export function AvatarStack({
  people,
  size = 44,
}: {
  people: { id: string; name?: string | null; url?: string | null }[];
  size?: number;
}) {
  const c = useTheme();
  if (people.length <= 1) {
    const p = people[0];
    return <Avatar name={p?.name} url={p?.url} seed={p?.id} size={size} />;
  }
  const small = Math.round(size * 0.66);
  const [a, b] = people;
  return (
    <View style={{ width: size, height: size }}>
      <Avatar name={a!.name} url={a!.url} seed={a!.id} size={small} />
      <Avatar
        name={b!.name}
        url={b!.url}
        seed={b!.id}
        size={small}
        style={{ position: 'absolute', right: 0, bottom: 0, borderWidth: 2, borderColor: c.card }}
      />
    </View>
  );
}
