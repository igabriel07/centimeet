import { useQuery } from '@tanstack/react-query';
import { useAuth } from './auth';
import { supabase } from './supabase';

export type MyProfile = { username: string; display_name: string; avatar_url: string | null; avatar_color: string | null };

/** Το προφίλ του συνδεδεμένου χρήστη (κοινή cache για Προφίλ, Νέα έξοδο κ.λπ.) */
export function useMyProfile() {
  const { session } = useAuth();
  const me = session?.user.id;
  return useQuery({
    queryKey: ['profile', me],
    enabled: !!me,
    queryFn: async () => {
      const { data, error } = await supabase.from('profiles').select('username, display_name, avatar_url, avatar_color').eq('id', me!).single();
      if (error) throw error;
      return data as MyProfile;
    },
  });
}

export type ProfileStats = {
  created_count: number;
  joined_count: number;
  total_count: number;
  friends_count: number;
  top_activity: import('@centimeet/shared').Activity | null;
  top_friend_name: string | null;
  top_friend_count: number | null;
  member_since: string | null;
};

/** Στατιστικά του Προφίλ (μόνο για τον ίδιο τον χρήστη) */
export function useProfileStats() {
  const { session } = useAuth();
  const me = session?.user.id;
  return useQuery({
    queryKey: ['profile-stats', me],
    enabled: !!me,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('my_profile_stats');
      if (error) throw error;
      return ((data as ProfileStats[] | null) ?? [])[0] ?? null;
    },
  });
}

/** Ίδιος κανόνας με τη βάση: πεζά λατινικά, αριθμοί, _ και . (3–24) */
export const USERNAME_RE = /^[a-z0-9_.]{3,24}$/;

/** Αλλαγή ονόματος / δημόσιου username. Το email δεν αλλάζει εδώ (έχει επιβεβαιωθεί στην εγγραφή). */
export async function updateMyProfile(me: string, patch: { display_name: string; username: string; avatar_color: string | null }) {
  const { error } = await supabase.from('profiles').update(patch).eq('id', me);
  if (error) {
    if (error.code === '23505') throw new Error('username_taken');
    if (error.code === '23514') throw new Error('invalid');
    throw error;
  }
}
