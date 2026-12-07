/**
 * Στρογγυλό εικονίδιο προφίλ: η φωτογραφία (avatar_url) αν υπάρχει,
 * αλλιώς το αρχικό του ονόματος σε κύκλο με σταθερό χρώμα ανά χρήστη.
 */
import { useSyncExternalStore } from 'react';
import { Image, View, type StyleProp, type ViewStyle } from 'react-native';
import { supabase } from '@/lib/supabase';
import { AppText as Text, useTheme } from './ui';

const COLORS = ['#3B6FE0', '#2E9E5B', '#8E44AD', '#E08E0B', '#0FA3B1', '#D6457A', '#5D6D7E', '#7CB342'];

/** Χρώματα που μπορεί να διαλέξει ο χρήστης για την εικόνα του (Προφίλ → Επεξεργασία) */
export const AVATAR_COLORS = [...COLORS, '#C0392B', '#1F7A8C', '#B7950B', '#34495E'];

// ---------- Χρώμα που διάλεξε ο χρήστης (profiles.avatar_color), κοινό για όλη την εφαρμογή ----------
// Τα avatars που εμφανίζονται μαζεύονται και φέρνονται με ΕΝΑ αίτημα (όχι ένα ανά avatar).
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const chosen = new Map<string, string | null>();
const pending = new Set<string>();
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | null = null;
let version = 0;

function notify() {
  version++;
  listeners.forEach((l) => l());
}

function request(id: string) {
  if (chosen.has(id) || pending.has(id) || !UUID_RE.test(id)) return;
  pending.add(id);
  timer ??= setTimeout(async () => {
    timer = null;
    const ids = [...pending];
    pending.clear();
    try {
      const { data } = await supabase.from('profiles').select('id, avatar_color').in('id', ids);
      for (const id of ids) chosen.set(id, null);
      for (const r of (data ?? []) as { id: string; avatar_color: string | null }[]) chosen.set(r.id, r.avatar_color);
    } catch {
      for (const id of ids) chosen.set(id, null);
    }
    notify();
  }, 30);
}

/** Μετά την αποθήκευση στο Προφίλ: άμεση αλλαγή παντού χωρίς ξαναφόρτωμα */
export function setChosenAvatarColor(id: string, color: string | null) {
  chosen.set(id, color);
  notify();
}

function useChosenColor(seed?: string): string | null | undefined {
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => version,
  );
  if (!seed) return undefined;
  request(seed);
  return chosen.get(seed);
}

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
  color,
}: {
  name?: string | null;
  url?: string | null;
  /** π.χ. το user_id — για σταθερό χρώμα */
  seed?: string;
  size?: number;
  style?: StyleProp<ViewStyle>;
  /** Συγκεκριμένο χρώμα (π.χ. προεπισκόπηση στην επεξεργασία προφίλ) */
  color?: string | null;
}) {
  const c = useTheme();
  const picked = useChosenColor(url || color ? undefined : seed);
  const base: ViewStyle = { width: size, height: size, borderRadius: size / 2, overflow: 'hidden' };
  if (url) {
    return (
      <View style={[base, { backgroundColor: c.border }, style]}>
        <Image source={{ uri: url }} style={{ width: size, height: size }} accessibilityIgnoresInvertColors />
      </View>
    );
  }
  return (
    <View style={[base, { backgroundColor: color || picked || avatarColor(seed ?? name ?? '?'), alignItems: 'center', justifyContent: 'center' }, style]}>
      <Text style={{ color: '#fff', fontWeight: '700', fontSize: Math.round(size * 0.42) }}>{initialOf(name)}</Text>
    </View>
  );
}

/** Ομαδική συνομιλία: έως 2 avatars το ένα πάνω στο άλλο */
export function AvatarStack({ people, size = 44 }: { people: { id: string; name?: string | null; url?: string | null }[]; size?: number }) {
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
