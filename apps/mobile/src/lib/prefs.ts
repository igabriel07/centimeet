/**
 * Προτιμήσεις που χρειάζεται ο server (ιδιωτικές, πίνακας user_prefs):
 *  - friendsDirectAdd: να με προσθέτουν φίλοι κατευθείαν σε συνάντηση (προεπιλογή: ναι)
 *  - groupsDirectAdd:  να με προσθέτουν κατευθείαν όταν καλούν μια ομάδα (προεπιλογή: όχι)
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from './auth';
import { supabase } from './supabase';

export type MyPrefs = { friendsDirectAdd: boolean; groupsDirectAdd: boolean };
export const DEFAULT_PREFS: MyPrefs = { friendsDirectAdd: true, groupsDirectAdd: false };

const key = (me?: string) => ['user-prefs', me] as const;

export function useMyPrefs() {
  const { session } = useAuth();
  const me = session?.user.id;
  return useQuery({
    queryKey: key(me),
    enabled: !!me,
    queryFn: async (): Promise<MyPrefs> => {
      const { data, error } = await supabase.from('user_prefs').select('friends_direct_add, groups_direct_add').eq('user_id', me!).maybeSingle();
      if (error) throw error;
      // Χωρίς γραμμή = προεπιλογές
      return data ? { friendsDirectAdd: data.friends_direct_add, groupsDirectAdd: data.groups_direct_add } : DEFAULT_PREFS;
    },
  });
}

export function useSetPref() {
  const { session } = useAuth();
  const me = session?.user.id;
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (patch: Partial<MyPrefs>) => {
      const cur = qc.getQueryData<MyPrefs>(key(me)) ?? DEFAULT_PREFS;
      const next = { ...cur, ...patch };
      const { error } = await supabase.from('user_prefs').upsert({
        user_id: me!,
        friends_direct_add: next.friendsDirectAdd,
        groups_direct_add: next.groupsDirectAdd,
        updated_at: new Date().toISOString(),
      });
      if (error) throw error;
      return next;
    },
    // Ο διακόπτης αλλάζει αμέσως· αν αποτύχει, επιστρέφει
    onMutate: async (patch) => {
      const prev = qc.getQueryData<MyPrefs>(key(me));
      qc.setQueryData<MyPrefs>(key(me), { ...(prev ?? DEFAULT_PREFS), ...patch });
      return { prev };
    },
    onError: (_e, _p, ctx) => qc.setQueryData(key(me), ctx?.prev),
    onSettled: () => qc.invalidateQueries({ queryKey: key(me) }),
  });
}
