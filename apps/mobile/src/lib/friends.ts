import { FriendGroupsSchema } from '@centimeet/shared';
import { useQuery } from '@tanstack/react-query';
import { supabase } from './supabase';

export type Profile = { id: string; username: string; display_name: string; avatar_url?: string | null };
export type FriendshipRow = {
  requester_id: string;
  addressee_id: string;
  status: 'pending' | 'accepted' | 'declined';
  requester: Profile;
  addressee: Profile;
};

/** Όλες οι (μη απορριφθείσες) φιλίες του χρήστη, με τα προφίλ και των δύο πλευρών */
export function useFriendships(me: string | undefined) {
  return useQuery({
    queryKey: ['friendships', me],
    enabled: !!me,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('friendships')
        .select(
          'requester_id, addressee_id, status, requester:profiles!friendships_requester_id_fkey(id, username, display_name, avatar_url), addressee:profiles!friendships_addressee_id_fkey(id, username, display_name, avatar_url)',
        )
        .neq('status', 'declined');
      if (error) throw error;
      return data as unknown as FriendshipRow[];
    },
  });
}

/** Τα προφίλ των φίλων (αποδεκτές φιλίες) */
export function acceptedFriends(rows: FriendshipRow[] | undefined, me: string | undefined): Profile[] {
  return (rows ?? [])
    .filter((r) => r.status === 'accepted')
    .map((r) => (r.requester_id === me ? r.addressee : r.requester));
}

/** Οι ομάδες φίλων μου (με τα μέλη που είναι ακόμη φίλοι) */
export function useMyGroups(me: string | undefined) {
  return useQuery({
    queryKey: ['friend-groups', me],
    enabled: !!me,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('my_groups');
      if (error) throw error;
      return FriendGroupsSchema.parse(data);
    },
  });
}

/** Αφαίρεση φίλου ή ακύρωση αιτήματος (σβήνει τη γραμμή φιλίας και από τις δύο πλευρές) */
export async function removeFriendship(me: string, other: string) {
  const { error } = await supabase
    .from('friendships')
    .delete()
    .or(`and(requester_id.eq.${me},addressee_id.eq.${other}),and(requester_id.eq.${other},addressee_id.eq.${me})`);
  if (error) throw error;
}

/** Ομάδες φίλων: δημιουργία / αλλαγή / διαγραφή (RPC, βλ. migration friend_groups_edit) */
export async function saveFriendGroup(input: { id?: string; name: string; members: string[] }) {
  const { data, error } = input.id
    ? await supabase.rpc('update_friend_group', { p_group: input.id, p_name: input.name, p_members: input.members })
    : await supabase.rpc('create_friend_group', { p_name: input.name, p_members: input.members });
  if (error) throw error;
  return (input.id ?? data) as string;
}

export async function deleteFriendGroup(id: string) {
  const { error } = await supabase.rpc('delete_friend_group', { p_group: id });
  if (error) throw error;
}
