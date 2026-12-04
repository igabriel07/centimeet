import { describe, expect, it } from 'vitest';
import { calendarEntries, entriesByDay, monthKey, monthNeighbours, upcomingEntries, type CalendarRow } from './calendar';

const row = (id: string, p: Partial<CalendarRow>): CalendarRow => ({ id, meet_at: null, meet_day: null, meet_part: null, status: 'decided', ...p });

describe('calendar', () => {
  const rows = [
    row('a', { meet_at: new Date(2026, 11, 10, 20, 0).toISOString() }),
    row('b', { meet_day: '2026-12-03', meet_part: 'evening' }),
    row('c', { meet_at: new Date(2026, 10, 2, 19, 0).toISOString() }),
    row('d', { meet_at: new Date(2027, 0, 5, 9, 0).toISOString() }),
    row('x', { meet_at: new Date(2026, 11, 11, 9, 0).toISOString(), status: 'cancelled' }),
    row('y', {}),
  ];
  const entries = calendarEntries(rows);

  it('κρατά μόνο όσες έχουν μέρα και δεν ακυρώθηκαν, κατά σειρά', () => {
    expect(entries.map((e) => e.row.id)).toEqual(['c', 'b', 'a', 'd']);
    expect(entries.find((e) => e.row.id === 'b')).toMatchObject({ day: '2026-12-03', timed: false });
  });

  it('ομαδοποιεί ανά μέρα του μήνα', () => {
    const m = entriesByDay(entries, 2026, 11);
    expect([...m.keys()].sort((x, y) => x - y)).toEqual([3, 10]);
  });

  it('μετρά πριν/μετά από τον μήνα', () => {
    expect(monthKey(2026, 11)).toBe('2026-12');
    expect(monthNeighbours(entries, 2026, 11)).toEqual({ before: 1, after: 1 });
    expect(monthNeighbours(entries, 2026, 10)).toEqual({ before: 0, after: 3 });
  });

  it('επερχόμενες: από σήμερα και μετά', () => {
    const up = upcomingEntries(entries, new Date(2026, 11, 3, 10, 0));
    expect(up.map((e) => e.row.id)).toEqual(['b', 'a', 'd']);
  });
});
