/**
 * 📅 Ημερολόγιο συναντήσεων: σε ποια μέρα πέφτει κάθε συνάντηση, ποιες είναι στον μήνα που βλέπεις,
 * πόσες είναι πριν/μετά από αυτόν (για τους αριθμούς στα βελάκια) και ποιες έρχονται (λίστα).
 */
import type { OutingHistoryRow } from './outings';
import { localDayKey } from './when';

export type CalendarRow = Pick<OutingHistoryRow, 'id' | 'meet_at' | 'meet_day' | 'meet_part' | 'status'>;

export type CalendarEntry<R extends CalendarRow = CalendarRow> = {
  row: R;
  /** «2026-12-05» (ώρα συσκευής) */
  day: string;
  /** Για ταξινόμηση: η ώρα συνάντησης· χωρίς ώρα → απόγευμα («απόψε» 21:00, αλλιώς 12:00) */
  sortAt: number;
  /** Έχει συγκεκριμένη ώρα */
  timed: boolean;
};

/** «2026-12» για το έτος/μήνα (month: 0 = Ιανουάριος) */
export const monthKey = (year: number, month: number) => `${year}-${String(month + 1).padStart(2, '0')}`;

/** Μόνο όσες έχουν μέρα (ώρα ή «σήμερα/αύριο/άλλη μέρα») και δεν ακυρώθηκαν· ταξινομημένες κατά ώρα */
export function calendarEntries<R extends CalendarRow>(rows: R[]): CalendarEntry<R>[] {
  const out: CalendarEntry<R>[] = [];
  for (const row of rows) {
    if (row.status === 'cancelled') continue;
    if (row.meet_at) {
      const d = new Date(row.meet_at);
      out.push({ row, day: localDayKey(d), sortAt: d.getTime(), timed: true });
    } else if (row.meet_day) {
      const at = new Date(`${row.meet_day}T${row.meet_part === 'evening' ? '21:00' : '12:00'}:00`).getTime();
      out.push({ row, day: row.meet_day, sortAt: at, timed: false });
    }
  }
  return out.sort((a, b) => a.sortAt - b.sortAt || a.row.id.localeCompare(b.row.id));
}

/** Μέρα → συναντήσεις της, για τον μήνα που φαίνεται */
export function entriesByDay<R extends CalendarRow>(entries: CalendarEntry<R>[], year: number, month: number) {
  const prefix = monthKey(year, month);
  const map = new Map<number, CalendarEntry<R>[]>();
  for (const e of entries) {
    if (!e.day.startsWith(prefix)) continue;
    const d = Number(e.day.slice(8, 10));
    map.set(d, [...(map.get(d) ?? []), e]);
  }
  return map;
}

/**
 * Αριθμοί στα βελάκια: πόσες συναντήσεις είναι σε προηγούμενους μήνες (γκρι — πέρασαν)
 * και πόσες σε επόμενους (κόκκινο — έρχονται).
 */
export function monthNeighbours(entries: CalendarEntry[], year: number, month: number) {
  const key = monthKey(year, month);
  let before = 0;
  let after = 0;
  for (const e of entries) {
    const m = e.day.slice(0, 7);
    if (m < key) before++;
    else if (m > key) after++;
  }
  return { before, after };
}

/** Όσες έρχονται (από σήμερα και μετά), η πιο κοντινή πρώτη */
export function upcomingEntries<R extends CalendarRow>(entries: CalendarEntry<R>[], now: Date): CalendarEntry<R>[] {
  const today = localDayKey(now);
  return entries.filter((e) => (e.timed ? e.sortAt >= now.getTime() - 3 * 3_600_000 : e.day >= today));
}
