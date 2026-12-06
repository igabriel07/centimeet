/**
 * 🔁 Επανάληψη συνάντησης: κάθε μέρα · κάθε εβδομάδα (σε συγκεκριμένες μέρες) · κάθε 2 εβδομάδες · κάθε μήνα.
 * Ο server φτιάχνει την επόμενη φορά μόλις περάσει η τρέχουσα (outing_series).
 */
import type { TFunction } from 'i18next';
import { supabase } from './supabase';

export type RepeatRule = 'daily' | 'weekly' | 'biweekly' | 'monthly';
/** days: μέρες ISO (1 = Δευτέρα … 7 = Κυριακή), μόνο για «κάθε εβδομάδα» */
export type Repeat = { rule: RepeatRule; days: number[] };
export const REPEAT_RULES: RepeatRule[] = ['daily', 'weekly', 'biweekly', 'monthly'];

/** Μέρα ISO μιας ημερομηνίας (1 = Δευτέρα … 7 = Κυριακή) */
export const isoDow = (d: Date) => ((d.getDay() + 6) % 7) + 1;

/** 1/1/2024 ήταν Δευτέρα */
const dayDate = (dow: number) => new Date(2024, 0, dow);
export const weekdayName = (dow: number, locale: string, style: 'long' | 'short' | 'narrow' = 'long') =>
  dayDate(dow).toLocaleDateString(locale, { weekday: style });

/** «Κάθε Τρίτη» · «Καθημερινές» · «Κάθε Τρί, Πέμ» · «Κάθε 2 εβδομάδες» … */
export function repeatLabel(t: TFunction, locale: string, r: Repeat | null | undefined): string {
  if (!r) return t('repeat.never');
  if (r.rule !== 'weekly') return t(`repeat.${r.rule}`);
  const days = [...new Set(r.days)].sort();
  if (days.length === 0) return t('repeat.weekly');
  if (days.length === 7) return t('repeat.daily');
  if (days.join() === '1,2,3,4,5') return t('repeat.weekdays');
  if (days.join() === '6,7') return t('repeat.weekends');
  if (days.length === 1) return t('repeat.everyDay', { day: weekdayName(days[0]!, locale) });
  return t('repeat.everyDay', { day: days.map((d) => weekdayName(d, locale, 'short')).join(', ') });
}

export async function setOutingRepeat(outingId: string, r: Repeat, opts: { directAdd?: boolean; viaGroups?: string[] } = {}) {
  const { error } = await supabase.rpc('set_outing_repeat', {
    p_outing: outingId,
    p_rule: r.rule,
    p_days: r.rule === 'weekly' ? r.days : [],
    p_direct_add: !!opts.directAdd,
    p_via_groups: opts.viaGroups ?? [],
  });
  if (error) throw error;
}

export async function stopOutingRepeat(outingId: string) {
  const { error } = await supabase.rpc('stop_outing_repeat', { p_outing: outingId });
  if (error) throw error;
}
