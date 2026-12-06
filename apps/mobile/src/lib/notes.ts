/**
 * «Για όσους έρχονται»: οδηγίες της συνάντησης (όροφος, κουδούνι, πώς θα έρθεις…).
 * Τις βλέπουν μόνο ο διοργανωτής και όσοι είπαν «Έρχομαι» (RLS στο outing_notes).
 */
import { useQuery } from '@tanstack/react-query';
import { supabase } from './supabase';

export const noteKeys = {
  note: (id: string) => ['outing-note', id] as const,
  has: (id: string) => ['outing-has-note', id] as const,
};

/** Οι οδηγίες (null αν δεν υπάρχουν ή αν δεν επιτρέπεται να τις δεις) */
/** myRsvp: μέρος του κλειδιού — μόλις πεις «Έρχομαι», ξαναφορτώνονται */
export function useOutingNote(outingId: string | undefined, enabled = true, myRsvp?: string) {
  return useQuery({
    queryKey: [...noteKeys.note(outingId ?? ''), myRsvp ?? ''],
    enabled: !!outingId && enabled,
    queryFn: async () => {
      const { data, error } = await supabase.from('outing_notes').select('body').eq('outing_id', outingId!).maybeSingle();
      if (error) throw error;
      return (data?.body as string | undefined) ?? null;
    },
  });
}

/** Υπάρχουν οδηγίες; (για καλεσμένους που δεν έχουν πει ακόμα «Έρχομαι») */
export function useOutingHasNote(outingId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: noteKeys.has(outingId ?? ''),
    enabled: !!outingId && enabled,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('outing_has_note', { p_outing: outingId! });
      if (error) throw error;
      return !!data;
    },
  });
}

/** Ο διοργανωτής γράφει/αλλάζει τις οδηγίες (κενό = διαγραφή) */
export async function saveOutingNote(outingId: string, body: string) {
  const text = body.trim();
  const { error } = text
    ? await supabase.from('outing_notes').upsert({ outing_id: outingId, body: text, updated_at: new Date().toISOString() })
    : await supabase.from('outing_notes').delete().eq('outing_id', outingId);
  if (error) throw error;
}
