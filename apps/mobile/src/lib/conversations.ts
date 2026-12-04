/** Συνομιλίες: κοινή λίστα (RPC my_conversations), τίτλος και κείμενο μηνυμάτων συστήματος */
import type { Activity } from '@centimeet/shared';
import type { TFunction } from 'i18next';
import { useQuery } from '@tanstack/react-query';
import { activityTitle, meetText } from './outings';
import { supabase } from './supabase';

type T = TFunction;

export type ConvMember = { id: string; name: string | null; avatarUrl: string | null };
export type ConvRow = {
  conversation_id: string;
  kind: 'direct' | 'outing' | 'group';
  /** Όνομα ομαδικής συνομιλίας (μόνο για kind 'group') */
  title: string | null;
  /** Είμαι ο διαχειριστής (δημιουργός) της ομάδας */
  is_admin: boolean;
  outing_id: string | null;
  members: ConvMember[];
  last_body: string | null;
  last_kind: string | null;
  last_meta: Record<string, unknown> | null;
  last_sender_id: string | null;
  last_sender_name: string | null;
  last_at: string | null;
  unread: boolean;
  /** Μόνο για συνομιλίες εξόδων */
  outing_title: string | null;
  activity: Activity | null;
  category: string | null;
  meet_at: string | null;
  meet_day: string | null;
  meet_part: string | null;
};

export const conversationsKey = (me: string | undefined) => ['conversations', me] as const;

export function useConversations(me: string | undefined) {
  return useQuery({
    queryKey: conversationsKey(me),
    enabled: !!me,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('my_conversations');
      if (error) throw error;
      return (data ?? []) as ConvRow[];
    },
  });
}

/** Έξοδος: «Ποτό · Απόψε» (ή ο τίτλος του διοργανωτή) — χωρίς το emoji, που είναι στον κύκλο */
function outingTitle(t: T, locale: string, r: ConvRow): string {
  const label = r.activity ? activityTitle(t, r.activity, r.category).replace(/^\S+\s/, '') : t('messages.tab_groups');
  const what = r.outing_title?.trim() || label;
  if (!r.meet_at && !r.meet_day) return what;
  const when = (iso: string) =>
    new Date(iso).toLocaleString(locale, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  return `${what} · ${meetText(t, when, r, locale)}`;
}

/** Τίτλος συνομιλίας: έξοδος → δραστηριότητα + ώρα · ομάδα → όνομα (ή μέλη) · ιδιωτική → το όνομα του άλλου */
export function convTitle(t: T, locale: string, r: ConvRow): string {
  const names = r.members.map((m) => m.name ?? '…').join(', ') || '…';
  if (r.kind === 'outing') return outingTitle(t, locale, r);
  if (r.kind === 'group') return r.title?.trim() || names;
  return names;
}

/** Μήνυμα συστήματος από τη δική μου πλευρά: «Δημιούργησες την ομάδα …» αντί για το όνομά μου */
export function systemText(t: T, me: string | undefined, body: string, meta: Record<string, unknown> | null | undefined): string {
  if (!me || meta?.user_id !== me) return body;
  const title = typeof meta.title === 'string' && meta.title ? meta.title : null;
  const names = typeof meta.names === 'string' ? meta.names : '';
  switch (meta.event) {
    case 'group_created':
      return title ? t('messages.youCreatedNamed', { title }) : t('messages.youCreated');
    case 'group_renamed':
      return title ? t('messages.youRenamed', { title }) : t('messages.youRemovedName');
    case 'members_added':
      return t('messages.youAdded', { names });
    case 'members_removed':
      return t('messages.youRemoved', { names });
    default:
      return body;
  }
}
