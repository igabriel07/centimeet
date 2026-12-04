import {
  ACTIVITIES,
  categoriesFor,
  CITIES,
  dayOffsetOf,
  dayTime,
  favoriteWhen,
  inHours,
  nextTimeOfDay,
  localDayKey,
  MAX_PARTICIPANTS,
  respondByFrom,
  timerAllowed,
  durationMinutes,
  endsAtAllowed,
  type Duration,
  timerMinutes,
  TRANSPORT_MODES,
  type TransportMode,
  type InHours,
  type InviteProfile,
  type FixedVenue,
  estimateMinutes,
  type PlaceMode,
  type RespondTimer,
} from '@centimeet/shared';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState, type ComponentProps, type ComponentRef, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Switch, View, useWindowDimensions } from 'react-native';
import { CategoryDropdown, CategoryPicker } from '@/components/CategoryPicker';
import { FixedPlacePicker } from '@/components/FixedPlacePicker';
import { OutingDetailsButton, OutingDetailsSheet, type OutingDetails } from '@/components/OutingDetails';
import { TimerField, TimerSheet, useTimerLabel } from '@/components/TimerPicker';
import { DurationField, DurationSheet } from '@/components/DurationPicker';
import { InvitePicker } from '@/components/InvitePicker';
import { acceptedFriends, useFriendships, useMyGroups } from '@/lib/friends';
import { PlaceSearch } from '@/components/PlaceSearch';
import { CustomWhenSheet, InHoursChip } from '@/components/WhenPicker';
import { MODE_EMOJI } from '@/components/ModeEstimates';
import { Avatar, AvatarStack } from '@/components/Avatar';
import { AppText as Text, Body, Button, Card, Chip, Input, Label, Row, Screen, useTheme } from '@/components/ui';
import { space, typeScale } from '@/theme';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useMyProfile } from '@/lib/profile';
import { APP_INVITE_URL, inviteToApp } from '@/lib/share';
import { durationLabel } from '@/lib/duration';
import { ACTIVITY_EMOJI, activityTitle, createOuting, errorMessage, fetchOutingHistory, outingKeys } from '@/lib/outings';
import { toFixedSaveInput, toParticipants, toSaveInput, useOuting, type DraftPerson } from '@/store/outing';

/**
 * Οδηγός νέας εξόδου σε μία οθόνη:
 * 1. δραστηριότητα & πόλη  2. ώρα (προαιρετική)  3. άτομα: όνομα, αφετηρία, μέσο
 * Με λογαριασμό: φίλοι από τη λίστα (δηλώνουν μόνοι τους) + «Αποθήκευση & πρόσκληση».
 */
export default function NewOuting() {
  const { t, i18n } = useTranslation();
  const c = useTheme();
  const o = useOuting();
  const qc = useQueryClient();
  const { session } = useAuth();
  const me = session?.user.id;
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [pickerOpen, setPickerOpen] = useState<'friends' | 'groups' | null>(null);
  const [categoryOpen, setCategoryOpen] = useState(false);
  const hasCategories = categoriesFor(o.activity).length > 0;
  const hasFriends = o.people.some((p) => p.userId && !p.isMe);
  // «Βρες μέρος»: χωρίς φίλους-προσκεκλημένους, όλοι (και μόνο «Εγώ») με αφετηρία (& μέσο, αν είναι ανοιχτό)
  const readyToFind = !hasFriends && !!toParticipants(o.people, o.anyMode);
  const profile = useMyProfile();
  const myName = profile.data?.display_name ?? '';
  const { ensureMe } = o;
  useEffect(() => ensureMe(myName), [ensureMe, myName]);

  // «Πότε;» — Τώρα · Σε Ν ώρες ▾ · Απόψε 21:00 · 📅 Άλλη μέρα/ώρα
  // Προαιρετικό: καμία προεπιλογή (null = δεν ορίστηκε ώρα)
  const [whenKey, setWhenKey] = useState<'now' | 'today' | 'tonight' | 'tomorrow' | 'hours' | 'custom' | 'favorite' | null>(null);
  /** «Άλλη μέρα» χωρίς ώρα (YYYY-MM-DD) */
  const [customDay, setCustomDay] = useState<string | undefined>();
  /** «Σήμερα» / «Άλλη μέρα» χωρίς ώρα → μόνο μέρα */
  const meetDay =
    whenKey === 'today' || whenKey === 'tonight'
      ? localDayKey(new Date())
      : whenKey === 'tomorrow'
        ? localDayKey(dayTime(new Date(), 1, 12, 0))
        : whenKey === 'custom'
          ? customDay
          : undefined;
  // 📅 Από το Ημερολόγιο (?day=YYYY-MM-DD): προεπιλογή η μέρα που πατήθηκε (σήμερα → «Σήμερα»)
  const { day: dayParam, from: fromParam } = useLocalSearchParams<{ day?: string; from?: string }>();
  /** «Πού πάμε;»: κλειστό αν η δραστηριότητα διαλέχτηκε ήδη στην αρχική· ανοιχτό από οπουδήποτε αλλού */
  const [whatOpen, setWhatOpen] = useState(fromParam !== 'home');
  useEffect(() => {
    if (!dayParam || !/^\d{4}-\d{2}-\d{2}$/.test(dayParam) || dayParam < localDayKey(new Date())) return;
    o.setDepartAt(undefined);
    if (dayParam === localDayKey(new Date())) {
      setWhenKey('today');
    } else {
      setWhenKey('custom');
      setCustomDay(dayParam);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dayParam]);
  const [hours, setHours] = useState<InHours>(1);
  const [customOpen, setCustomOpen] = useState(false);

  // «Επιπλέον ρυθμίσεις» (πάντα μαζεμένες στην αρχή): χρονόμετρο απάντησης
  const [extraOpen, setExtraOpen] = useState(false);
  const [timer, setTimer] = useState<RespondTimer | null>(null);
  // «Διαλέγω εγώ το μέρος»: χωρίς αφετηρίες — ο διοργανωτής ορίζει το μαγαζί/σημείο
  // «Πού;»: fair = δίκαιο σημείο · fixed = διαλέγω εγώ · none = χωρίς μέρος
  const [placeMode, setPlaceMode] = useState<PlaceMode>('none');
  /** «Πού;» κλειστό από προεπιλογή — στη γραμμή του τίτλου φαίνεται η επιλογή */
  const [whereOpen, setWhereOpen] = useState(false);
  /** Χωρίς αφετηρίες (fixed / none): οι άλλοι απαντούν μόνο αν έρχονται */
  const fixedPlace = placeMode !== 'fair';
  const [venue, setVenue] = useState<FixedVenue | undefined>();
  // Αν άλλαξε η ώρα και η προθεσμία πέφτει μετά τη συνάντηση → βγαίνει
  useEffect(() => {
    if (timer && !timerAllowed(timerMinutes(timer), new Date(), o.departAt)) setTimer(null);
  }, [timer, o.departAt]);
  const timerLabel = useTimerLabel();
  const [timerOpen, setTimerOpen] = useState(false);
  // Κρυφή λίστα καλεσμένων (προεπιλογή: όλοι βλέπουν όλους)
  const [hideParticipants, setHideParticipants] = useState(false);
  // ⏱ Διάρκεια εξόδου (λεπτά) — προαιρετική
  // ώρες ή μέρες (τροχός) ή «Άλλη» = ακριβής λήξη (ημερολόγιο + ώρα)
  const [duration, setDuration] = useState<Duration | null>(null);
  const [durationOpen, setDurationOpen] = useState(false);
  const [endOpen, setEndOpen] = useState(false);
  const durationInput = duration?.kind === 'end' ? { endsAt: duration.iso } : duration ? { durationMinutes: durationMinutes(duration) } : {};
  // Άλλαξε η ώρα συνάντησης και η λήξη έμεινε πριν → βγαίνει
  useEffect(() => {
    if (duration?.kind === 'end' && !endsAtAllowed(duration.iso, new Date(), o.departAt)) setDuration(null);
  }, [duration, o.departAt]);
  // ✎ Τίτλος & περιγραφή (κουμπί πάνω δεξιά → pop-up)
  const [details, setDetails] = useState<OutingDetails>({
    title: '',
    description: '',
  });
  const [detailsOpen, setDetailsOpen] = useState(false);
  const detailsInput = {
    title: details.title || undefined,
    description: details.description || undefined,
  };
  // ⭐ Η «αγαπημένη» επιλογή ώρας του χρήστη (από τις εξόδους που οργάνωσε) — αλλιώς καμία έξτρα επιλογή
  const history = useQuery({
    queryKey: outingKeys.history,
    enabled: !!me,
    staleTime: 10 * 60_000,
    queryFn: fetchOutingHistory,
  });
  const favorite = history.data ? favoriteWhen(history.data) : null;
  const favoriteIso = () =>
    favorite?.kind === 'hours'
      ? inHours(new Date(), favorite.hours).toISOString()
      : favorite
        ? nextTimeOfDay(new Date(), favorite.hour, favorite.minute).toISOString()
        : undefined;
  // Πόλη & Πότε: κλειστά από προεπιλογή — στη γραμμή του τίτλου φαίνεται η τρέχουσα επιλογή
  const [cityOpen, setCityOpen] = useState(false);
  const [whenOpen, setWhenOpen] = useState(false);
  const favoriteLabel = (() => {
    if (!favorite) return '';
    if (favorite.kind === 'hours')
      return `⭐ ${t('wizard.inHoursMany', { n: favorite.hours.toLocaleString(i18n.language?.startsWith('en') ? 'en-GB' : 'el-GR') })}`;
    const at = nextTimeOfDay(new Date(), favorite.hour, favorite.minute);
    const hm = `${String(favorite.hour).padStart(2, '0')}:${String(favorite.minute).padStart(2, '0')}`;
    const today = dayOffsetOf(new Date(), at) === 0;
    return `⭐ ${t(today ? (favorite.hour >= 18 ? 'wizard.tonight' : 'wizard.today') : 'wizard.tomorrow')} ${hm}`;
  })();
  /** Επιλογή «μόνο μέρα» / «τώρα»: δεύτερο πάτημα → αποεπιλογή */
  const toggleDay = (key: 'now' | 'today' | 'tonight' | 'tomorrow') => {
    setWhenKey(whenKey === key ? null : key);
    o.setDepartAt(undefined);
  };
  const locale = i18n.language?.startsWith('en') ? 'en-GB' : 'el-GR';
  const customLabel =
    whenKey === 'custom' && customDay
      ? `📅 ${new Date(`${customDay}T12:00:00`).toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short' })}`
      : whenKey === 'custom' && o.departAt
        ? `📅 ${new Date(o.departAt).toLocaleString(locale, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })}`
        : `📅 ${t('wizard.custom')}`;
  const whenSummary =
    whenKey === 'now' || whenKey === 'today' || whenKey === 'tonight' || whenKey === 'tomorrow'
      ? t(`wizard.${whenKey}`)
      : whenKey === 'hours'
        ? t(hours === 1 ? 'wizard.inHourOne' : 'wizard.inHoursMany', {
            n: hours.toLocaleString(locale),
          })
        : whenKey === 'custom'
          ? customLabel
          : whenKey === 'favorite'
            ? favoriteLabel
            : t('wizard.whenUnset');

  // «Πρόσκληση στην εφαρμογή»: μήνυμα + @username (για να σε προσθέσουν) + link λήψης
  const [copied, setCopied] = useState(false);
  async function invite() {
    const username = profile.data?.username;
    const message = [t('wizard.inviteMessage'), username ? t('wizard.inviteAddMe', { username }) : null, APP_INVITE_URL || null].filter(Boolean).join('\n\n');
    if ((await inviteToApp(message)) === 'copied') {
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  }

  /** Αφετηρίες & μέσα χρειάζονται μόνο για το «Δίκαιο σημείο» (το διαλέγεις στο «Πού;») */
  const fromOn = placeMode === 'fair';
  /** «Διαλέγω εγώ το μέρος»: προαιρετική αφετηρία (για απόσταση/χρόνο ως το μαγαζί) */
  const [myFromOn, setMyFromOn] = useState(false);
  const meP = o.people.find((p) => p.isMe);

  async function find() {
    if (hasFriends) {
      Alert.alert(t('wizard.friendsDeclare'));
      return;
    }
    const participants = toParticipants(o.people, o.anyMode);
    if (!participants) {
      Alert.alert(t('wizard.missingInfo'));
      return;
    }
    setLoading(true);
    try {
      const res = await api.suggestions({
        city: o.city,
        activity: o.activity,
        category: o.category,
        departAt: o.departAt,
        participants,
      });
      o.setSuggestions(res);
      router.push('/outing/results');
    } catch (e) {
      Alert.alert(t('common.error'), e instanceof ApiError ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }

  async function saveFixed() {
    if (placeMode === 'fixed' && !venue) {
      Alert.alert(t('fixed.needVenue'));
      return;
    }
    setSaving(true);
    try {
      const id = await createOuting({
        activity: o.activity,
        category: o.category,
        city: o.city,
        meetAt: o.departAt,
        meetDay,
        meetPart: whenKey === 'tonight' ? 'evening' : undefined,
        respondBy: timer ? respondByFrom(new Date(), timerMinutes(timer)).toISOString() : undefined,
        hideParticipants,
        venue: placeMode === 'fixed' ? venue : undefined,
        noPlace: placeMode === 'none',
        ...durationInput,
        ...detailsInput,
        ...toFixedSaveInput(o.people),
      });
      qc.invalidateQueries({ queryKey: outingKeys.mine });
      qc.invalidateQueries({ queryKey: outingKeys.history });
      const invited = hasFriends;
      o.reset();
      setTimer(null);
      setHideParticipants(false);
      setVenue(undefined);
      setDuration(null);
      setDetails({ title: '', description: '' });
      setPlaceMode('none');
      if (invited) {
        // Όπως η κανονική πρόσκληση: κλείνει → αρχική
        if (router.canDismiss()) router.dismissAll();
        else router.replace('/(tabs)');
        Alert.alert(t('wizard.inviteSent'), t('fixed.inviteSentBody'));
      } else {
        router.replace(`/outing/${id}`);
      }
    } catch (e) {
      Alert.alert(t('common.error'), errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  async function save() {
    const input = toSaveInput(o.people, o.anyMode);
    if (!input.ok) {
      Alert.alert(t(input.error === 'needMe' ? 'wizard.needMe' : 'wizard.missingGuests'));
      return;
    }
    setSaving(true);
    try {
      const id = await createOuting({
        activity: o.activity,
        category: o.category,
        city: o.city,
        meetAt: o.departAt,
        meetDay,
        meetPart: whenKey === 'tonight' ? 'evening' : undefined,
        respondBy: timer ? respondByFrom(new Date(), timerMinutes(timer)).toISOString() : undefined,
        hideParticipants,
        ...durationInput,
        ...detailsInput,
        ...input,
      });
      setTimer(null);
      setHideParticipants(false);
      setDuration(null);
      setDetails({ title: '', description: '' });
      qc.invalidateQueries({ queryKey: outingKeys.mine });
      qc.invalidateQueries({ queryKey: outingKeys.history });
      const invited = input.invitees.length > 0;
      o.reset();
      if (!invited) {
        // Μόνος σου (ή με επισκέπτες): η σελίδα της εξόδου — εκεί καλείς φίλους όποτε θέλεις
        router.replace(`/outing/${id}`);
        return;
      }
      // Κλείνει η «Νέα έξοδος» → αρχική (οι προσκεκλημένοι παίρνουν push)
      if (router.canDismiss()) router.dismissAll();
      else router.replace('/(tabs)');
      Alert.alert(t('wizard.inviteSent'), t('wizard.inviteSentBody'));
    } catch (e) {
      Alert.alert(t('common.error'), errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen>
      <Stack.Screen
        options={{
          // ✎ Ο τίτλος που έβαλε ο χρήστης αντικαθιστά το «Νέα έξοδος»
          title: details.title || t('wizard.newOuting'),
          headerRight: () => <OutingDetailsButton filled={!!(details.title || details.description)} onPress={() => setDetailsOpen(true)} />,
        }}
      />
      <OutingDetailsSheet visible={detailsOpen} value={details} onClose={() => setDetailsOpen(false)} onSave={setDetails} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 120 }} keyboardShouldPersistTaps="handled">
          <FoldLabel label={t('wizard.whatFor')} summary={activityTitle(t, o.activity, o.category)} open={whatOpen} onToggle={() => setWhatOpen((v) => !v)} />
          {whatOpen ? (
            <Row>
              {ACTIVITIES.map((a) => (
                <Chip
                  key={a}
                  label={`${ACTIVITY_EMOJI[a]} ${t(`activity.${a}`)}`}
                  selected={o.activity === a}
                  onPress={() => {
                    if (a === o.activity) return hasCategories && setCategoryOpen(true);
                    o.setActivity(a);
                    if (categoriesFor(a).length) setCategoryOpen(true);
                  }}
                />
              ))}
            </Row>
          ) : null}
          {whatOpen && hasCategories ? <CategoryDropdown activity={o.activity} value={o.category} onPress={() => setCategoryOpen(true)} /> : null}
          {categoryOpen ? (
            <CategoryPicker
              activity={o.activity}
              visible
              selected={o.category}
              onClose={() => setCategoryOpen(false)}
              onSelect={(cat) => {
                o.setCategory(cat);
                setCategoryOpen(false);
              }}
            />
          ) : null}

          <FoldLabel label={t('wizard.city')} summary={t(`city.${o.city}`)} open={cityOpen} onToggle={() => setCityOpen((v) => !v)} />
          {cityOpen ? (
            <Row>
              {CITIES.map((ct) => (
                <Chip key={ct} label={t(`city.${ct}`)} selected={o.city === ct} onPress={() => o.setCity(ct)} />
              ))}
            </Row>
          ) : null}

          <FoldLabel label={t('wizard.when')} summary={whenSummary} unset={!whenKey} open={whenOpen} onToggle={() => setWhenOpen((v) => !v)} />
          {whenOpen ? (
            <Row>
              <Chip label={t('wizard.now')} selected={whenKey === 'now'} onPress={() => toggleDay('now')} />
              {/* Σήμερα / Αύριο: μόνο μέρα, χωρίς συγκεκριμένη ώρα */}
              <Chip label={t('wizard.today')} selected={whenKey === 'today'} onPress={() => toggleDay('today')} />
              {/* 🌙 Απόψε: σήμερα το βράδυ, χωρίς συγκεκριμένη ώρα */}
              <Chip label={t('wizard.tonight')} selected={whenKey === 'tonight'} onPress={() => toggleDay('tonight')} />
              <Chip label={t('wizard.tomorrow')} selected={whenKey === 'tomorrow'} onPress={() => toggleDay('tomorrow')} />
              <InHoursChip
                hours={hours}
                selected={whenKey === 'hours'}
                onSelect={(h) => {
                  setHours(h);
                  setWhenKey('hours');
                  o.setDepartAt(inHours(new Date(), h).toISOString());
                }}
                onDeselect={() => {
                  setWhenKey(null);
                  o.setDepartAt(undefined);
                }}
              />
              <Chip label={customLabel} selected={whenKey === 'custom'} onPress={() => setCustomOpen(true)} />
              {favorite ? (
                <Chip
                  label={favoriteLabel}
                  selected={whenKey === 'favorite'}
                  onPress={() => {
                    if (whenKey === 'favorite') {
                      setWhenKey(null);
                      o.setDepartAt(undefined);
                      return;
                    }
                    setWhenKey('favorite');
                    o.setDepartAt(favoriteIso());
                  }}
                />
              ) : null}
            </Row>
          ) : null}
          <CustomWhenSheet
            visible={customOpen}
            initial={whenKey === 'custom' ? o.departAt : undefined}
            initialDay={whenKey === 'custom' ? customDay : undefined}
            onClose={() => setCustomOpen(false)}
            onConfirm={(v) => {
              setCustomOpen(false);
              setWhenKey('custom');
              // Χωρίς ώρα → μόνο μέρα· αλλιώς συγκεκριμένη ώρα
              setCustomDay(v.day);
              o.setDepartAt(v.iso);
            }}
          />

          {/* «Πού;» — δίκαιο σημείο (αλγόριθμος) · διαλέγω εγώ το μέρος · χωρίς μέρος */}
          <FoldLabel
            label={t('fixed.where')}
            summary={placeMode === 'fair' ? `⚖️ ${t('fixed.fairTitle')}` : placeMode === 'fixed' ? `📍 ${t('fixed.title')}` : `🤝 ${t('fixed.noneTitle')}`}
            open={whereOpen}
            onToggle={() => setWhereOpen((v) => !v)}
          />
          {whereOpen ? (
            <View style={{ gap: 8 }} accessibilityRole="radiogroup">
              {(
                [
                  ['fair', '⚖️', t('fixed.fairTitle'), t('fixed.fairHint')],
                  ['fixed', '📍', t('fixed.title'), t('fixed.hint')],
                  ['none', '🤝', t('fixed.noneTitle'), t('fixed.noneHint')],
                ] as const
              ).map(([mode, icon, label, hint]) => (
                <PlaceModeTile
                  key={mode}
                  icon={icon}
                  label={label}
                  hint={hint}
                  selected={placeMode === mode}
                  onPress={() => {
                    setPlaceMode(mode);
                    if (mode !== 'fixed') setVenue(undefined);
                  }}
                />
              ))}
            </View>
          ) : null}

          {/* Επιπλέον ρυθμίσεις — μαζεμένες· πάτημα → ανοίγουν από κάτω */}
          <Pressable
            onPress={() => setExtraOpen((v) => !v)}
            accessibilityRole="button"
            accessibilityState={{ expanded: extraOpen }}
            style={({ pressed }) => ({
              flexDirection: 'row',
              alignItems: 'center',
              gap: 8,
              marginTop: 20,
              paddingVertical: 12,
              paddingHorizontal: 14,
              borderRadius: 12,
              borderWidth: 1,
              borderColor: c.border,
              backgroundColor: pressed ? c.chip : c.card,
            })}
          >
            <Ionicons name="options-outline" size={18} color={c.muted} />
            <Body style={{ flex: 1, fontWeight: '600' }}>{t('wizard.extra')}</Body>
            {!extraOpen && (timer || hideParticipants || duration) ? (
              <Body style={{ color: c.primary, fontWeight: '600' }}>
                {[timer ? `⏳ ${timerLabel(timer)}` : null, duration ? `⏱ ${durationLabel(t, duration, locale)}` : null, hideParticipants ? '🙈' : null]
                  .filter(Boolean)
                  .join(' · ')}
              </Body>
            ) : null}
            <Ionicons name={extraOpen ? 'chevron-up' : 'chevron-down'} size={18} color={c.muted} />
          </Pressable>
          {extraOpen ? (
            <View style={{ paddingTop: 12, paddingHorizontal: 4 }}>
              <Body style={{ fontWeight: '600' }}>⏳ {t('timer.title')}</Body>
              <Body muted style={{ marginTop: 2, marginBottom: 8, fontSize: 13 }}>
                {t('timer.hint')}
              </Body>
              <TimerField value={timer} onPress={() => setTimerOpen(true)} />
              {timer && !hasFriends ? (
                <Body muted style={{ marginTop: 6, fontSize: 13 }}>
                  ℹ️ {t('timer.needFriends')}
                </Body>
              ) : null}

              <View
                style={{
                  height: 1,
                  backgroundColor: c.border,
                  marginVertical: 14,
                }}
              />
              <Body style={{ fontWeight: '600' }}>⏱ {t('duration.title')}</Body>
              <Body muted style={{ marginTop: 2, marginBottom: 8, fontSize: 13 }}>
                {t('duration.hint')}
              </Body>
              <DurationField value={duration} onPress={() => setDurationOpen(true)} />

              <View
                style={{
                  height: 1,
                  backgroundColor: c.border,
                  marginVertical: 14,
                }}
              />
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <View style={{ flex: 1 }}>
                  <Body style={{ fontWeight: '600' }}>🙈 {t('hidden.title')}</Body>
                  <Body muted style={{ marginTop: 2, fontSize: 13 }}>
                    {t('hidden.hint')}
                  </Body>
                </View>
                <Switch
                  value={hideParticipants}
                  onValueChange={setHideParticipants}
                  trackColor={{ true: c.primary, false: c.border }}
                  thumbColor="#fff"
                  // Στο web το react-native-web έχει δικά του props για τα χρώματα
                  {...(Platform.OS === 'web'
                    ? ({
                        activeThumbColor: '#fff',
                        activeTrackColor: c.primary,
                      } as object)
                    : {})}
                  accessibilityLabel={t('hidden.title')}
                />
              </View>
            </View>
          ) : null}
          <DurationSheet
            visible={durationOpen}
            value={duration}
            onClose={() => setDurationOpen(false)}
            onConfirm={(v) => {
              setDurationOpen(false);
              setDuration(v ? { kind: 'amount', ...v } : null);
            }}
            onPickEnd={() => {
              setDurationOpen(false);
              setEndOpen(true);
            }}
          />
          <CustomWhenSheet
            visible={endOpen}
            allowNoTime={false}
            title={`⏱ ${t('duration.titleEnd')}`}
            confirmLabel={t('duration.setEnd')}
            // Πρόταση: 2 ώρες μετά τη συνάντηση
            initial={duration?.kind === 'end' ? duration.iso : o.departAt ? new Date(new Date(o.departAt).getTime() + 2 * 3600_000).toISOString() : undefined}
            after={o.departAt}
            onClose={() => setEndOpen(false)}
            onConfirm={(v) => {
              setEndOpen(false);
              if (v.iso) setDuration({ kind: 'end', iso: v.iso });
            }}
          />
          <TimerSheet
            visible={timerOpen}
            value={timer}
            meetAt={o.departAt}
            onClose={() => setTimerOpen(false)}
            onConfirm={(v) => {
              setTimerOpen(false);
              setTimer(v);
            }}
          />
          {/* «Διαλέγω εγώ»: αναζήτηση μέρους κάτω από τις επιπλέον ρυθμίσεις */}
          {placeMode === 'fixed' ? (
            <View style={{ marginTop: 16 }}>
              <FixedPlacePicker city={o.city} activity={o.activity} category={o.category} value={venue} onChange={setVenue} />
            </View>
          ) : null}

          {/* 📍 Η αφετηρία σου — δίκαιο σημείο: απαραίτητη · διαλέγω εγώ: προαιρετική (απόσταση/χρόνος ως το μαγαζί) */}
          {placeMode !== 'none' && meP ? (
            <MyStart
              person={meP}
              optional={placeMode === 'fixed'}
              on={placeMode === 'fair' || myFromOn}
              onToggle={setMyFromOn}
              venue={placeMode === 'fixed' ? venue : undefined}
            />
          ) : null}

          <Label>{t('wizard.people')}</Label>
          {/* Όσοι πρόσθεσες χειροκίνητα (οι φίλοι εμφανίζονται πιο κάτω, στους προσκεκλημένους) */}
          {o.people
            .filter((p) => !p.userId && !p.isMe)
            .map((p, i) => (
              <Card key={p.id}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Input
                    style={{ flex: 1 }}
                    value={p.name}
                    onChangeText={(name) => o.updatePerson(p.id, { name })}
                    placeholder={`${t('wizard.personName')} ${i + 1}`}
                  />
                  <Pressable onPress={() => o.removePerson(p.id)} hitSlop={10} accessibilityLabel="remove">
                    <Body muted style={{ fontSize: 20 }}>
                      ✕
                    </Body>
                  </Pressable>
                </View>
                {/* Από πού ξεκινάει / με τι — μόνο στο «Δίκαιο σημείο» (το «με τι» ακολουθεί τον διακόπτη της δικής σου αφετηρίας) */}
                {fromOn ? (
                  <>
                    <Body style={{ fontWeight: '600', marginTop: 12, marginBottom: 6 }}>{t('wizard.from')}</Body>
                    <PlaceSearch
                      city={o.city}
                      personName={p.name.trim() || undefined}
                      value={p.originPlace}
                      onSelect={(pl) => o.updatePerson(p.id, { origin: pl.location, originPlace: pl })}
                    />
                    {!o.anyMode ? (
                      <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 12 }}>
                        <Body style={{ flex: 1, fontWeight: '600' }}>{t('wizard.how')}</Body>
                        <ModeDropdown value={p.mode} onChange={(m) => o.updatePerson(p.id, { mode: m })} />
                      </View>
                    ) : null}
                  </>
                ) : null}
              </Card>
            ))}
          <View style={{ gap: 8 }}>
            {o.people.length < MAX_PARTICIPANTS ? (
              // Μικρό, διακριτικό: προσθήκη ατόμου χωρίς λογαριασμό
              <Pressable
                onPress={() => o.addPerson()}
                accessibilityRole="button"
                style={({ pressed }) => ({
                  alignSelf: 'flex-start',
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 4,
                  paddingVertical: 6,
                  paddingHorizontal: 12,
                  borderRadius: 999,
                  borderWidth: 1,
                  borderColor: c.border,
                  backgroundColor: pressed ? c.chip : 'transparent',
                })}
              >
                <Ionicons name="add" size={16} color={c.text} />
                <Body style={{ fontSize: 14, fontWeight: '600' }}>{t('wizard.addPerson')}</Body>
              </Pressable>
            ) : null}
            {/* Πρόσκληση: φίλοι & ομάδα δίπλα-δίπλα — ανοίγουν pop-up */}
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <InviteTile
                icon="people"
                label={t('wizard.inviteFriends')}
                hint={me ? t('wizard.inviteFriendsHint') : t('wizard.signInToInvite')}
                onPress={() => setPickerOpen('friends')}
              />
              <InviteTile
                icon="people-circle"
                label={t('wizard.inviteGroupShort')}
                hint={me ? t('wizard.inviteGroupHint') : t('wizard.signInToInvite')}
                onPress={() => setPickerOpen('groups')}
              />
            </View>

            {/* Όσοι προσκλήθηκαν (φίλοι & ομάδες), με − για αφαίρεση */}
            <InvitedList me={me} fixed={fixedPlace} onEdit={setPickerOpen} />

            {/* Έντονο: φέρνει νέους χρήστες */}
            <Button title={copied ? t('wizard.inviteCopied') : t('wizard.inviteToApp')} onPress={invite} />
          </View>
        </ScrollView>

        {/* Κάτω κουμπί:
            φίλοι/ομάδα → «Στείλε πρόσκληση» (δηλώνουν μόνοι τους)·
            μόνο χειροκίνητα άτομα με διευθύνσεις → «Βρες το δίκαιο σημείο»· αλλιώς τίποτα */}
        {fixedPlace ? (
          // «Διαλέγω εγώ» (μόλις οριστεί το μέρος) / «Χωρίς μέρος»: και μόνος σου — καλείς φίλους μετά
          placeMode === 'none' || venue ? (
            <View
              style={{
                position: 'absolute',
                left: 0,
                right: 0,
                bottom: 0,
                padding: 16,
                gap: 8,
                backgroundColor: c.bg,
              }}
            >
              {me ? (
                <Button title={hasFriends ? t('wizard.sendInvite') : t('wizard.createOuting')} onPress={saveFixed} loading={saving} />
              ) : (
                <Body muted style={{ textAlign: 'center' }}>
                  {t('wizard.signInToCreate')}
                </Body>
              )}
            </View>
          ) : null
        ) : hasFriends || readyToFind ? (
          <View
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              bottom: 0,
              padding: 16,
              gap: 8,
              backgroundColor: c.bg,
            }}
          >
            {hasFriends ? (
              <Button title={t('wizard.sendInvite')} onPress={save} loading={saving} />
            ) : (
              <>
                <Button title={o.people.length > 1 ? t('wizard.find') : t('wizard.findSolo')} onPress={find} loading={loading} />
                {/* Χωρίς παρέα ακόμα: αποθήκευση της εξόδου → κάλεσμα φίλων από τη σελίδα της */}
                {me && o.people.length === 1 ? (
                  <Pressable onPress={save} disabled={saving} accessibilityRole="button" style={{ alignItems: 'center', paddingVertical: 6 }}>
                    <Body style={{ color: c.primary, fontWeight: '600' }}>{saving ? t('common.loading') : t('wizard.saveInviteLater')}</Body>
                  </Pressable>
                ) : null}
              </>
            )}
          </View>
        ) : null}
      </KeyboardAvoidingView>

      <FriendsPopup visible={pickerOpen === 'friends'} me={me} onClose={() => setPickerOpen(null)} />
      <GroupsPopup visible={pickerOpen === 'groups'} me={me} onClose={() => setPickerOpen(null)} />
    </Screen>
  );
}

/** Τίτλος ενότητας που ανοιγοκλείνει: όνομα αριστερά, τρέχουσα επιλογή + βελάκι δεξιά */
function FoldLabel({ label, summary, unset, open, onToggle }: { label: string; summary: string; unset?: boolean; open: boolean; onToggle: () => void }) {
  const c = useTheme();
  return (
    <Pressable
      onPress={onToggle}
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      accessibilityLabel={`${label}: ${summary}`}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        marginTop: space.xl,
        marginBottom: open ? space.sm : 0,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <Text
        style={{
          flex: 1,
          color: c.muted,
          fontSize: typeScale.label,
          fontWeight: '600',
          textTransform: 'uppercase',
          letterSpacing: 0.5,
        }}
      >
        {label}
      </Text>
      <Text
        style={{
          color: unset ? c.muted : c.primary,
          fontWeight: '600',
          fontSize: typeScale.small,
        }}
        numberOfLines={1}
      >
        {summary}
      </Text>
      <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={c.muted} />
    </Pressable>
  );
}

/**
 * 📍 «Η αφετηρία σου»: αναζήτηση διεύθυνσης + «Με τι έρχεσαι;».
 * optional («Διαλέγω εγώ το μέρος»): διακόπτης για την αφετηρία — κλειστός → κρύβονται όλα (και το μέσο).
 * Με μαγαζί & αφετηρία: απόσταση (μέσο κλειστό) ή εκτιμώμενος χρόνος (μέσο ανοιχτό).
 */
function MyStart({
  person,
  optional,
  on,
  onToggle,
  venue,
}: {
  person: DraftPerson;
  optional: boolean;
  on: boolean;
  onToggle: (v: boolean) => void;
  venue?: FixedVenue;
}) {
  const { t, i18n } = useTranslation();
  const c = useTheme();
  const o = useOuting();
  const locale = i18n.language?.startsWith('en') ? 'en-GB' : 'el-GR';
  const modeOn = !o.anyMode;
  let trip: string | null = null;
  if (optional && on && person.origin && venue) {
    const est = estimateMinutes(person.origin, venue.location, person.mode ?? 'car');
    const km = `${est.distanceKm.toLocaleString(locale, { maximumFractionDigits: 1 })} km`;
    trip =
      modeOn && person.mode
        ? t('wizard.tripTime', { emoji: MODE_EMOJI[person.mode], min: Math.max(1, Math.round(est.durationMin)), km, name: venue.name })
        : t('wizard.tripKm', { km, name: venue.name });
  }
  return (
    <>
      <Label>{t(optional ? 'wizard.myStartOptional' : 'wizard.myStart')}</Label>
      <Card>
        {optional ? (
          <ToggleLabel label={t('wizard.myFrom')} value={on} onChange={onToggle} />
        ) : (
          <Body style={{ fontWeight: '600', marginBottom: 6 }}>{t('wizard.myFrom')}</Body>
        )}
        {on ? (
          <>
            <PlaceSearch city={o.city} value={person.originPlace} onSelect={(pl) => o.updatePerson(person.id, { origin: pl.location, originPlace: pl })} />
            <ToggleLabel
              label={t('wizard.myHow')}
              value={modeOn}
              onChange={(v) => o.setAnyMode(!v)}
              extra={modeOn ? <ModeDropdown value={person.mode} onChange={(m) => o.updatePerson(person.id, { mode: m })} /> : null}
            />
            {!optional && !modeOn ? (
              <Body muted style={{ fontSize: 12 }}>
                {t('wizard.howSwitchOff')}
              </Body>
            ) : null}
            {trip ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8, padding: 10, borderRadius: 10, backgroundColor: c.chip }}>
                <Body style={{ flex: 1, fontWeight: '600' }}>{trip}</Body>
              </View>
            ) : optional && person.origin && !venue ? (
              <Body muted style={{ fontSize: 12, marginTop: 6 }}>
                {t('wizard.pickVenueForTrip')}
              </Body>
            ) : null}
          </>
        ) : null}
      </Card>
    </>
  );
}

/** «Με τι έρχεται;»: dropdown με τα μέσα (δίπλα στον τίτλο), αντί για όλα τα chips ανοιχτά */
function ModeDropdown({ value, onChange }: { value?: TransportMode; onChange: (m: TransportMode) => void }) {
  const { t } = useTranslation();
  const c = useTheme();
  const anchor = useRef<ComponentRef<typeof View>>(null);
  const [menu, setMenu] = useState<{ right: number; y: number } | null>(null);
  const { width } = useWindowDimensions();
  const open = () => anchor.current?.measureInWindow((x, y, w, h) => setMenu({ right: Math.max(8, width - x - w), y: y + h + 4 }));
  return (
    <View ref={anchor} collapsable={false}>
      <Pressable
        onPress={open}
        accessibilityRole="button"
        accessibilityLabel={`${t('wizard.how')} ${value ? t(`mode.${value}`) : t('wizard.pickMode')}`}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: 4,
          paddingVertical: 6,
          paddingLeft: 12,
          paddingRight: 8,
          borderRadius: 999,
          backgroundColor: value ? c.primary : c.chip,
          opacity: pressed ? 0.85 : 1,
        })}
      >
        <Text style={{ color: value ? c.primaryText : c.text, fontWeight: '600', fontSize: typeScale.small }}>
          {value ? `${MODE_EMOJI[value]} ${t(`mode.${value}`)}` : t('wizard.pickMode')}
        </Text>
        <Ionicons name="chevron-down" size={16} color={value ? c.primaryText : c.text} />
      </Pressable>
      <Modal visible={!!menu} transparent animationType="fade" onRequestClose={() => setMenu(null)}>
        <Pressable style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} onPress={() => setMenu(null)} accessibilityLabel="close" />
        {menu ? (
          <View
            style={{
              position: 'absolute',
              right: menu.right,
              top: menu.y,
              minWidth: 190,
              paddingVertical: 6,
              borderRadius: 12,
              borderWidth: 1,
              borderColor: c.border,
              backgroundColor: c.card,
              shadowColor: '#000',
              shadowOpacity: 0.15,
              shadowRadius: 12,
              elevation: 8,
            }}
          >
            {TRANSPORT_MODES.map((m) => {
              const active = m === value;
              return (
                <Pressable
                  key={m}
                  onPress={() => {
                    setMenu(null);
                    onChange(m);
                  }}
                  accessibilityRole="menuitem"
                  accessibilityState={{ selected: active }}
                  style={({ pressed }) => ({
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 10,
                    paddingVertical: 10,
                    paddingHorizontal: 14,
                    backgroundColor: active || pressed ? c.chip : 'transparent',
                  })}
                >
                  <Text style={{ fontSize: 18 }}>{MODE_EMOJI[m]}</Text>
                  <Text style={{ flex: 1, color: active ? c.primary : c.text, fontWeight: active ? '700' : '500', fontSize: typeScale.body }}>
                    {t(`mode.${m}`)}
                  </Text>
                  {active ? <Ionicons name="checkmark" size={18} color={c.primary} /> : null}
                </Pressable>
              );
            })}
          </View>
        ) : null}
      </Modal>
    </View>
  );
}

/** Τίτλος ενότητας με διακόπτη τέρμα δεξιά στην ίδια γραμμή· κλειστό/ανενεργό → γκρι */
function ToggleLabel({
  label,
  value,
  disabled,
  onChange,
  extra,
}: {
  label: string;
  value: boolean;
  disabled?: boolean;
  onChange: (v: boolean) => void;
  /** Π.χ. dropdown, ανάμεσα στον τίτλο και τον διακόπτη */
  extra?: ReactNode;
}) {
  const c = useTheme();
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        marginTop: 12,
        marginBottom: 6,
        opacity: disabled ? 0.45 : 1,
      }}
    >
      <Body
        style={{
          flex: 1,
          color: value ? c.text : c.muted,
          fontWeight: value ? '600' : '400',
        }}
      >
        {label}
      </Body>
      {extra ? <View style={{ marginRight: 10 }}>{extra}</View> : null}
      <Switch
        value={value}
        disabled={disabled}
        onValueChange={onChange}
        trackColor={{ true: c.primary, false: c.border }}
        thumbColor="#fff"
        {...(Platform.OS === 'web'
          ? ({
              activeThumbColor: '#fff',
              activeTrackColor: c.primary,
            } as object)
          : {})}
        accessibilityLabel={label}
      />
    </View>
  );
}

/** «Πού;»: επιλογή τρόπου (γραμμή με εικονίδιο, τίτλο, περιγραφή και radio) */
function PlaceModeTile({ icon, label, hint, selected, onPress }: { icon: string; label: string; hint: string; selected: boolean; onPress: () => void }) {
  const c = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingVertical: 12,
        paddingHorizontal: 14,
        borderRadius: 14,
        borderWidth: selected ? 2 : 1,
        borderColor: selected ? c.primary : c.border,
        backgroundColor: selected || pressed ? c.chip : c.card,
      })}
    >
      <Body style={{ fontSize: 24 }}>{icon}</Body>
      <View style={{ flex: 1 }}>
        <Body style={{ fontWeight: '700' }}>{label}</Body>
        <Body muted style={{ fontSize: 12 }}>
          {hint}
        </Body>
      </View>
      <Ionicons name={selected ? 'radio-button-on' : 'radio-button-off'} size={22} color={selected ? c.primary : c.muted} />
    </Pressable>
  );
}

/** Πλακίδιο πρόσκλησης (εικονίδιο πάνω, τίτλος, μικρή περιγραφή) — δύο δίπλα-δίπλα */
function InviteTile({
  icon,
  label,
  hint,
  badge,
  disabled,
  onPress,
}: {
  icon: ComponentProps<typeof Ionicons>['name'];
  label: string;
  hint?: string;
  badge?: string;
  disabled?: boolean;
  onPress?: () => void;
}) {
  const c = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      style={({ pressed }) => ({
        flex: 1,
        alignItems: 'center',
        gap: 4,
        paddingVertical: 14,
        paddingHorizontal: 8,
        borderRadius: 14,
        borderWidth: 1.5,
        borderColor: disabled ? c.border : c.primary,
        borderStyle: disabled ? 'dashed' : 'solid',
        backgroundColor: pressed ? c.chip : c.card,
      })}
    >
      <Ionicons name={icon} size={28} color={disabled ? c.muted : c.primary} />
      <Body
        style={{
          fontWeight: '700',
          textAlign: 'center',
          color: disabled ? c.muted : c.text,
        }}
      >
        {label}
      </Body>
      {hint ? (
        <Body muted style={{ fontSize: 12, textAlign: 'center' }}>
          {hint}
        </Body>
      ) : null}
      {badge ? (
        <View
          style={{
            position: 'absolute',
            top: 6,
            right: 6,
            backgroundColor: c.chip,
            borderRadius: 999,
            paddingHorizontal: 7,
            paddingVertical: 1,
          }}
        >
          <Body style={{ fontSize: 11, fontWeight: '600', color: c.muted }}>{badge}</Body>
        </View>
      ) : null}
    </Pressable>
  );
}

/** Οι μεμονωμένα προσκεκλημένοι φίλοι, ως προφίλ (για τα pop-ups) */
function directFriends(people: DraftPerson[]): InviteProfile[] {
  return people.filter((p) => p.userId && !p.isMe && p.direct).map((p) => ({ id: p.userId!, username: '', display_name: p.name }));
}

/** Pop-up «Φίλοι»: πάνω η λίστα φίλων με +, κάτω η πρόσκληση με − */
function FriendsPopup({ visible, me, onClose }: { visible: boolean; me?: string; onClose: () => void }) {
  const { t } = useTranslation();
  const o = useOuting();
  const q = useFriendships(me);
  const friends = acceptedFriends(q.data, me);
  return (
    <InvitePicker
      visible={visible}
      title={`👥 ${t('wizard.inviteFriends')}`}
      loading={!!me && q.isLoading}
      emptyText={me ? t('invite.noFriends') : t('wizard.signInToInvite')}
      items={friends.map((f) => ({
        id: f.id,
        title: f.display_name,
        subtitle: `@${f.username}`,
        emoji: '👤',
      }))}
      selected={directFriends(o.people).map((f) => f.id)}
      onClose={onClose}
      onConfirm={(ids) => {
        o.setInvites(
          friends.filter((f) => ids.includes(f.id)),
          o.invitedGroups,
          me,
        );
        onClose();
      }}
    />
  );
}

/** Pop-up «Ομάδα»: πάνω οι ομάδες με +, κάτω η πρόσκληση με − */
function GroupsPopup({ visible, me, onClose }: { visible: boolean; me?: string; onClose: () => void }) {
  const { t } = useTranslation();
  const o = useOuting();
  const q = useMyGroups(me);
  const groups = q.data ?? [];
  return (
    <InvitePicker
      visible={visible}
      title={`👪 ${t('wizard.inviteGroupShort')}`}
      loading={!!me && q.isLoading}
      emptyText={me ? t('invite.noGroups') : t('wizard.signInToInvite')}
      items={groups.map((g) => ({
        id: g.id,
        title: g.name,
        subtitle: g.members.length ? g.members.map((m) => m.display_name).join(', ') : t('invite.emptyGroup'),
        emoji: '👪',
      }))}
      selected={o.invitedGroups.map((g) => g.id)}
      onClose={onClose}
      onConfirm={(ids) => {
        o.setInvites(
          directFriends(o.people),
          groups.filter((g) => ids.includes(g.id)),
          me,
        );
        onClose();
      }}
    />
  );
}

/** Λίστα προσκεκλημένων κάτω από τα κουμπιά: ομάδες (με τα μέλη) και μεμονωμένοι φίλοι, με − */
function InvitedList({ me, fixed, onEdit }: { me?: string; fixed?: boolean; onEdit: (which: 'friends' | 'groups') => void }) {
  const { t } = useTranslation();
  const c = useTheme();
  const o = useOuting();
  const direct = o.people.filter((p) => p.userId && !p.isMe && p.direct);
  // Φωτογραφίες προφίλ: από τη λίστα φίλων (και τα μέλη των ομάδων)
  const friendsQ = useFriendships(me);
  const avatars = new Map<string, string | null | undefined>();
  for (const f of acceptedFriends(friendsQ.data, me)) avatars.set(f.id, f.avatar_url);
  for (const g of o.invitedGroups) for (const m of g.members) if (!avatars.get(m.id)) avatars.set(m.id, m.avatar_url);
  if (!direct.length && !o.invitedGroups.length) return null;

  const rows = [
    ...o.invitedGroups.map((g) => ({
      key: `g:${g.id}`,
      avatar: <AvatarStack people={g.members.slice(0, 2).map((m) => ({ id: m.id, name: m.display_name, url: m.avatar_url }))} size={36} />,
      title: g.name,
      subtitle: g.members.map((m) => m.display_name).join(', ') || t('invite.emptyGroup'),
      edit: 'groups' as const,
      remove: () =>
        o.setInvites(
          directFriends(o.people),
          o.invitedGroups.filter((x) => x.id !== g.id),
          me,
        ),
    })),
    ...direct.map((p) => ({
      key: `f:${p.userId}`,
      avatar: <Avatar name={p.name} url={avatars.get(p.userId!)} seed={p.userId} size={36} />,
      title: p.name,
      subtitle: undefined as string | undefined,
      edit: 'friends' as const,
      remove: () =>
        o.setInvites(
          directFriends(o.people).filter((f) => f.id !== p.userId),
          o.invitedGroups,
          me,
        ),
    })),
  ];
  const total = o.people.filter((p) => p.userId && !p.isMe).length;

  return (
    <Card style={{ marginBottom: 0 }}>
      <Body style={{ fontWeight: '700', marginBottom: 4 }}>{t('invite.invited', { count: total })}</Body>
      {rows.map((r) => (
        <View
          key={r.key}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 10,
            paddingVertical: 6,
          }}
        >
          {r.avatar}
          <Pressable style={{ flex: 1 }} onPress={() => onEdit(r.edit)} accessibilityRole="button">
            <Body style={{ fontWeight: '600' }}>{r.title}</Body>
            {r.subtitle ? (
              <Body muted style={{ fontSize: 12 }}>
                {r.subtitle}
              </Body>
            ) : null}
          </Pressable>
          <Pressable
            onPress={r.remove}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={`${t('invite.remove')}: ${r.title}`}
            style={{
              width: 32,
              height: 32,
              borderRadius: 16,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: c.chip,
            }}
          >
            <Ionicons name="remove" size={20} color={c.danger} />
          </Pressable>
        </View>
      ))}
      <Body muted style={{ fontSize: 12, marginTop: 4 }}>
        {t(fixed ? 'invite.fixedNote' : 'invite.declareNote')}
      </Body>
    </Card>
  );
}
