/**
 * 📅 Ημερολόγιο συναντήσεων.
 *  - Πάνω: ο μήνας, με βελάκια για προηγούμενο/επόμενο. Στη γωνία κάθε βελακιού: πόσες συναντήσεις
 *    υπάρχουν πριν (γκρι, πέρασαν) / μετά (κόκκινο, έρχονται) από τον μήνα που φαίνεται.
 *  - Πίνακας ημερών: σήμερα με πράσινο περίγραμμα, μέρες με συνάντηση με κόκκινο.
 *    Πάτημα σε μέρα → pop-up: οι συναντήσεις της (ή «θέλεις να κανονίσεις;»), με «Νέα συνάντηση»
 *    καρφιτσωμένο στο κάτω μέρος.
 *  - Κάτω: όλες οι επερχόμενες, η πιο κοντινή πρώτη (με scroll).
 */
import {
  calendarEntries,
  calendarWeeks,
  entriesByDay,
  localDayKey,
  monthNeighbours,
  upcomingEntries,
  type CalendarEntry,
  type OutingHistoryRow,
} from '@centimeet/shared';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, View } from 'react-native';
import { Sheet } from '@/components/Sheet';
import { AppText as Text, Body, Button, Card, Screen, useTheme } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { ACTIVITY_EMOJI, activityTitle, errorMessage, fetchOutingHistory, outingKeys } from '@/lib/outings';
import { useOuting } from '@/store/outing';
import { radius, space, typeScale } from '@/theme';
import { PullRefresh } from '@/components/PullRefresh';

type Entry = CalendarEntry<OutingHistoryRow>;

function useLocale() {
  const { i18n } = useTranslation();
  return i18n.language?.startsWith('en') ? 'en-GB' : 'el-GR';
}

/** Ονόματα ημερών (Δευτέρα πρώτη), π.χ. «Δευ» */
function useWeekdays() {
  const locale = useLocale();
  return useMemo(() => Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + i).toLocaleDateString(locale, { weekday: 'short' })), [locale]);
}

/** «Πέμ 10 Δεκ · 20:00» ή «Πέμ 10 Δεκ · απόψε» */
function useEntryWhen() {
  const { t } = useTranslation();
  const locale = useLocale();
  return (e: Entry, withDay = true) => {
    const d = e.timed ? new Date(e.sortAt) : new Date(`${e.day}T12:00:00`);
    const day = d.toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short' });
    const time = e.timed
      ? d.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      : e.row.meet_part === 'evening'
        ? t('calendar.evening')
        : t('calendar.noTime');
    return withDay ? `${day} · ${time}` : time;
  };
}

export default function CalendarScreen() {
  const { t } = useTranslation();
  const c = useTheme();
  const locale = useLocale();
  const weekdays = useWeekdays();
  const { session } = useAuth();
  const resetOuting = useOuting((s) => s.reset);
  const now = new Date();
  const today = localDayKey(now);
  const [month, setMonth] = useState({ y: now.getFullYear(), m: now.getMonth() });
  /** Η μέρα που πατήθηκε (YYYY-MM-DD) → pop-up */
  const [picked, setPicked] = useState<string | null>(null);

  const history = useQuery({ queryKey: outingKeys.history, enabled: !!session, queryFn: fetchOutingHistory });
  const entries = useMemo(() => calendarEntries(history.data ?? []), [history.data]);
  const byDay = useMemo(() => entriesByDay(entries, month.y, month.m), [entries, month]);
  const { before, after } = useMemo(() => monthNeighbours(entries, month.y, month.m), [entries, month]);
  const upcoming = useMemo(() => upcomingEntries(entries, new Date()), [entries]);
  const weeks = calendarWeeks(month.y, month.m);
  const isThisMonth = month.y === now.getFullYear() && month.m === now.getMonth();

  const shift = (delta: number) => setMonth(({ y, m }) => ({ y: y + Math.floor((m + delta) / 12), m: (((m + delta) % 12) + 12) % 12 }));
  const dayKey = (d: number) => `${month.y}-${String(month.m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

  const create = (day?: string) => {
    setPicked(null);
    resetOuting();
    router.push(day ? { pathname: '/outing/new', params: { day } } : '/outing/new');
  };

  if (!session) {
    return (
      <Screen>
        <Text style={{ color: c.muted, textAlign: 'center', padding: space.xl }}>{t('calendar.signIn')}</Text>
      </Screen>
    );
  }

  const title = new Date(month.y, month.m, 1).toLocaleDateString(locale, { month: 'long', year: 'numeric' });

  const header = (
    <View>
      {/* Μήνας + βελάκια */}
      <View style={st.monthRow}>
        <Arrow dir="back" count={before} color={c.muted} label={t('calendar.prev')} onPress={() => shift(-1)} />
        <Pressable
          onPress={() => setMonth({ y: now.getFullYear(), m: now.getMonth() })}
          disabled={isThisMonth}
          accessibilityRole="button"
          accessibilityLabel={isThisMonth ? title : `${title} · ${t('calendar.today')}`}
          style={{ flex: 1, alignItems: 'center' }}
        >
          <Text style={{ color: c.text, fontSize: typeScale.title, fontWeight: '700', textTransform: 'capitalize' }}>{title}</Text>
          {!isThisMonth ? <Text style={{ color: c.primary, fontSize: typeScale.small, marginTop: 2 }}>{t('calendar.backToday')}</Text> : null}
        </Pressable>
        <Arrow dir="forward" count={after} color={c.danger} label={t('calendar.next')} onPress={() => shift(1)} />
      </View>

      {/* Πίνακας ημερών */}
      <View style={[st.grid, { backgroundColor: c.card, borderColor: c.border }]}>
        <View style={st.week}>
          {weekdays.map((w) => (
            <Text key={w} style={[st.weekday, { color: c.muted }]}>
              {w}
            </Text>
          ))}
        </View>
        {weeks.map((week, wi) => (
          <View key={wi} style={st.week}>
            {week.map((d, di) => {
              if (d == null) return <View key={di} style={st.cell} />;
              const key = dayKey(d);
              const count = byDay.get(d)?.length ?? 0;
              const isToday = key === today;
              const past = key < today;
              return (
                <Pressable
                  key={di}
                  onPress={() => setPicked(key)}
                  accessibilityRole="button"
                  accessibilityLabel={`${d}${count ? ` · ${t('calendar.count', { count })}` : ''}`}
                  style={st.cell}
                >
                  {({ pressed }) => (
                    <View
                      style={[
                        st.day,
                        count ? { backgroundColor: c.danger } : null,
                        isToday ? { borderWidth: 2, borderColor: c.good } : null,
                        pressed && !count ? { backgroundColor: c.chip } : null,
                        pressed && count ? { opacity: 0.8 } : null,
                      ]}
                    >
                      <Text
                        style={{
                          color: count ? '#fff' : past ? c.muted : c.text,
                          fontWeight: count || isToday ? '700' : '400',
                          opacity: past && !count ? 0.6 : 1,
                        }}
                      >
                        {d}
                      </Text>
                      {count > 1 ? <Text style={st.multi}>{count}</Text> : null}
                    </View>
                  )}
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>

      <Text style={[st.section, { color: c.muted }]}>{t('calendar.upcoming')}</Text>
      {history.isLoading ? <ActivityIndicator style={{ marginTop: space.lg }} /> : null}
      {history.error ? <Body muted>{errorMessage(history.error)}</Body> : null}
    </View>
  );

  return (
    <Screen>
      <FlatList
        showsVerticalScrollIndicator={false}
        showsHorizontalScrollIndicator={false}
        refreshControl={<PullRefresh />}
        data={upcoming}
        keyExtractor={(e) => e.row.id}
        ListHeaderComponent={header}
        contentContainerStyle={{ padding: 20, paddingTop: space.md, gap: space.sm, paddingBottom: space.xl }}
        renderItem={({ item }) => <EntryCard e={item} />}
        ListEmptyComponent={
          history.isLoading || history.error ? undefined : (
            <View style={{ alignItems: 'center', gap: space.md, paddingVertical: space.lg }}>
              <Body muted style={{ textAlign: 'center' }}>
                {t('calendar.emptyUpcoming')}
              </Body>
              <Button title={`＋ ${t('calendar.new')}`} onPress={() => create()} />
            </View>
          )
        }
      />
      <DaySheet
        day={picked}
        entries={picked ? (byDay.get(Number(picked.slice(8, 10))) ?? []) : []}
        today={today}
        onClose={() => setPicked(null)}
        onCreate={create}
      />
    </Screen>
  );
}

/** Βελάκι μήνα με αριθμό στη γωνία πάνω δεξιά */
function Arrow({ dir, count, color, label, onPress }: { dir: 'back' | 'forward'; count: number; color: string; label: string; onPress: () => void }) {
  const c = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={count ? `${label} · ${count}` : label}
      hitSlop={6}
      style={({ pressed }) => [st.arrow, { backgroundColor: pressed ? c.chip : c.card, borderColor: c.border }]}
    >
      <Ionicons name={dir === 'back' ? 'chevron-back' : 'chevron-forward'} size={22} color={c.text} />
      {count ? (
        <View style={[st.badge, { backgroundColor: color, borderColor: c.bg }]}>
          <Text style={st.badgeText}>{count > 99 ? '99+' : count}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

function EntryCard({ e, onOpen, withDay = true }: { e: Entry; onOpen?: () => void; withDay?: boolean }) {
  const { t } = useTranslation();
  const c = useTheme();
  const when = useEntryWhen();
  const r = e.row;
  return (
    <Card
      onPress={() => {
        onOpen?.();
        router.push(`/outing/${r.id}`);
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <View style={[st.dateBox, { backgroundColor: c.chip }]}>
          <Text style={{ fontSize: 22 }}>{ACTIVITY_EMOJI[r.activity]}</Text>
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ color: c.text, fontWeight: '700', fontSize: 16 }} numberOfLines={1}>
            {r.title || activityTitle(t, r.activity, r.category).replace(/^\S+\s/, '')}
          </Text>
          <Text style={{ color: c.danger, fontWeight: '600', fontSize: typeScale.small, marginTop: 2 }}>{when(e, withDay)}</Text>
          {r.venue_name ? (
            <Text style={{ color: c.muted, fontSize: typeScale.small, marginTop: 2 }} numberOfLines={1}>
              📍 {r.venue_name}
            </Text>
          ) : null}
        </View>
        <Ionicons name="chevron-forward" size={18} color={c.muted} />
      </View>
    </Card>
  );
}

/** Pop-up μιας μέρας: οι συναντήσεις της, και καρφιτσωμένο κάτω το «Νέα συνάντηση» */
function DaySheet({
  day,
  entries,
  today,
  onClose,
  onCreate,
}: {
  day: string | null;
  entries: Entry[];
  today: string;
  onClose: () => void;
  onCreate: (day: string) => void;
}) {
  const { t } = useTranslation();
  const locale = useLocale();
  const past = !!day && day < today;
  const title = day ? new Date(`${day}T12:00:00`).toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' }) : '';
  return (
    <Sheet
      visible={!!day}
      title={title}
      onClose={onClose}
      footer={past || !day ? undefined : <Button title={`＋ ${t(entries.length ? 'calendar.newAnother' : 'calendar.new')}`} onPress={() => onCreate(day)} />}
    >
      {entries.length ? (
        <View style={{ gap: space.sm }}>
          {entries.map((e) => (
            <EntryCard key={e.row.id} e={e} withDay={false} onOpen={onClose} />
          ))}
        </View>
      ) : (
        <Body muted style={{ paddingVertical: space.sm }}>
          {past ? t('calendar.pastEmpty') : t('calendar.askCreate')}
        </Body>
      )}
    </Sheet>
  );
}

const CELL = 44;
const st = StyleSheet.create({
  monthRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginBottom: space.md },
  arrow: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  badge: {
    position: 'absolute',
    top: -6,
    right: -6,
    minWidth: 20,
    height: 20,
    paddingHorizontal: 5,
    borderRadius: 10,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { color: '#fff', fontSize: 11, fontWeight: '700' },
  grid: { borderWidth: 1, borderRadius: radius.md, padding: space.sm },
  week: { flexDirection: 'row' },
  weekday: { flex: 1, textAlign: 'center', fontSize: 12, fontWeight: '600', paddingVertical: 6, textTransform: 'capitalize' },
  cell: { flex: 1, height: CELL, alignItems: 'center', justifyContent: 'center' },
  day: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  multi: { position: 'absolute', bottom: 1, fontSize: 8, color: '#fff', fontWeight: '700' },
  section: { fontSize: typeScale.body, fontWeight: '700', marginTop: space.lg, marginBottom: space.xs },
  dateBox: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
});
