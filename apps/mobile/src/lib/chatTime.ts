/**
 * Ώρα στη λίστα συνομιλιών (όπως στο Messenger):
 *  - σήμερα            → 14:05
 *  - τις τελευταίες 6 μέρες → Τρι
 *  - φέτος             → 13 Νοε
 *  - προηγούμενο έτος  → 13/11/2025
 */
export function chatTime(iso: string, locale = 'el-GR', now: Date = new Date()): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const startOf = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((startOf(now) - startOf(d)) / 86_400_000);
  if (days <= 0) return d.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  if (days < 7) return clean(d.toLocaleDateString(locale, { weekday: 'short' }));
  if (d.getFullYear() === now.getFullYear()) return clean(d.toLocaleDateString(locale, { day: 'numeric', month: 'short' }));
  return d.toLocaleDateString(locale, { day: 'numeric', month: 'numeric', year: 'numeric' });
}

/** «Νοε.» → «Νοε» */
const clean = (s: string) => s.replace(/\./g, '');

/** Κόβει το κείμενο στο όριο και βάζει «…» */
export function clip(text: string, max = 40): string {
  const one = text.replace(/\s+/g, ' ').trim();
  return one.length > max ? `${one.slice(0, max - 1).trimEnd()}…` : one;
}
