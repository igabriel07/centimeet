import {
  categoriesFor,
  CITIES,
  dayTime,
  inHours,
  localDayKey,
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
  type FriendGroup,
  type FixedVenue,
  estimateMinutes,
  type PlaceMode,
  type RespondTimer,
} from '@centimeet/shared';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQueryClient } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState, type ComponentProps, type ComponentRef, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Alert,
  type GestureResponderEvent,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Switch,
  View,
  useWindowDimensions,
} from 'react-native';
import { ActivityTiles } from '@/components/ActivityTiles';
import { BlurBackdrop } from '@/components/BlurBackdrop';
import { CategoryDropdown, CategoryPicker } from '@/components/CategoryPicker';
import { FixedPlacePicker } from '@/components/FixedPlacePicker';
import { OutingDetailsButton, OutingDetailsSheet, type OutingDetails } from '@/components/OutingDetails';
import { TimerField, TimerSheet, useTimerLabel } from '@/components/TimerPicker';
import { DurationField, DurationSheet } from '@/components/DurationPicker';
import { InvitePicker } from '@/components/InvitePicker';
import { acceptedFriends, useFriendships, useMyGroups } from '@/lib/friends';
import { PlaceSearch } from '@/components/PlaceSearch';
import { CustomWhenSheet, InHoursChip, RepeatChip, WeekdayPicker } from '@/components/WhenPicker';
import { isoDow, repeatLabel, setOutingRepeat, type Repeat } from '@/lib/repeat';
import { saveOutingNote } from '@/lib/notes';
import { MODE_EMOJI } from '@/components/ModeEstimates';
import { Avatar, AvatarStack } from '@/components/Avatar';
import { AppText as Text, Body, Button, Card, Chip, Input, Label, Row, Screen, useTheme } from '@/components/ui';
import { space, typeScale } from '@/theme';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useMyProfile } from '@/lib/profile';
import { APP_INVITE_URL, inviteToApp } from '@/lib/share';
import { durationLabel } from '@/lib/duration';
import { activityTitle, createOuting, errorMessage, outingKeys } from '@/lib/outings';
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
  // 🔁 Επανάληψη: χρειάζεται μέρα ή ώρα (όχι «Τώρα»)
  const [repeat, setRepeat] = useState<Repeat | null>(null);
  const whenDate = whenKey === 'now' ? null : meetDay ? new Date(`${meetDay}T12:00:00`) : o.departAt ? new Date(o.departAt) : null;
  const baseDow = whenDate ? isoDow(whenDate) : 0;
  useEffect(() => {
    if (!baseDow) setRepeat(null);
    // «Κάθε εβδομάδα» με μία μέρα: ακολουθεί τη μέρα της συνάντησης
    else setRepeat((r) => (r?.rule === 'weekly' && r.days.length === 1 && r.days[0] !== baseDow ? { ...r, days: [baseDow] } : r));
  }, [baseDow]);
  // 📅 Από το Ημερολόγιο (?day=YYYY-MM-DD): προεπιλογή η μέρα που πατήθηκε (σήμερα → «Σήμερα»)
  const { day: dayParam, from: fromParam } = useLocalSearchParams<{ day?: string; from?: string }>();
  /** «Πού πάμε;»: κλειστό αν η δραστηριότητα διαλέχτηκε ήδη στην αρχική· ανοιχτό από οπουδήποτε αλλού */
  // Μόνο μία ενότητα ανοιχτή κάθε φορά (Τι · Πόλη · Πότε · Πού · Επιπλέον ρυθμίσεις)
  const [openSection, setOpenSection] = useState<'what' | 'city' | 'when' | 'where' | 'extra' | null>(fromParam !== 'home' ? 'what' : null);
  const toggleSection = (k: 'what' | 'city' | 'when' | 'where' | 'extra') => setOpenSection((cur) => (cur === k ? null : k));
  const whatOpen = openSection === 'what';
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
  /** «🕘 Ώρα» σε επιλογή μόνο-μέρας (Σήμερα/Αύριο/…): το ημερολόγιο ανοίγει σε αυτή τη μέρα, με ώρα */
  const [timeOpen, setTimeOpen] = useState(false);

  // «Επιπλέον ρυθμίσεις» (πάντα μαζεμένες στην αρχή): χρονόμετρο απάντησης
  // Και οι «Επιπλέον ρυθμίσεις» μετράνε ως ενότητα: ανοίγουν/κλείνουν μαζί με τις υπόλοιπες
  const extraOpen = openSection === 'extra';
  const [timer, setTimer] = useState<RespondTimer | null>(null);
  // «Διαλέγω εγώ το μέρος»: χωρίς αφετηρίες — ο διοργανωτής ορίζει το μαγαζί/σημείο
  // «Πού;»: fair = δίκαιο σημείο · fixed = διαλέγω εγώ · none = χωρίς μέρος
  const [placeMode, setPlaceMode] = useState<PlaceMode>('none');
  /** «Πού;» κλειστό από προεπιλογή — στη γραμμή του τίτλου φαίνεται η επιλογή */
  const whereOpen = openSection === 'where';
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
  // ✅ «Βάλε τους κατευθείαν»: μόνο «Διαλέγω εγώ» / «Χωρίς μέρος» και με καλεσμένους φίλους
  const [directAdd, setDirectAdd] = useState(false);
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
    notes: '',
  });
  const [detailsOpen, setDetailsOpen] = useState(false);
  const detailsInput = {
    title: details.title || undefined,
    description: details.description || undefined,
  };
  // ⭐ Η «αγαπημένη» επιλογή ώρας του χρήστη (από τις εξόδους που οργάνωσε) — αλλιώς καμία έξτρα επιλογή
  // Πόλη & Πότε: κλειστά από προεπιλογή — στη γραμμή του τίτλου φαίνεται η τρέχουσα επιλογή
  const cityOpen = openSection === 'city';
  const [invitedPeek, setInvitedPeek] = useState(false);

  // «Πού;» ανοιχτό + πάτημα οπουδήποτε αλλού (όχι σύρσιμο/scroll) → κλείνει.
  // Τα γεγονότα αγγίγματος «ανεβαίνουν»: πρώτα το «Πού;» σημειώνει ότι το πάτημα ήταν μέσα του, μετά η οθόνη αποφασίζει.
  const tap = useRef<{ x: number; y: number; inside: boolean } | null>(null);
  const markInside = () => {
    if (tap.current) tap.current.inside = true;
    else tap.current = { x: NaN, y: NaN, inside: true };
  };
  const tapDown = (x: number, y: number) => {
    tap.current = { x, y, inside: !!tap.current?.inside };
  };
  const tapUp = (x: number, y: number) => {
    const t0 = tap.current;
    tap.current = null;
    if (!t0 || t0.inside) return;
    if (Math.hypot(x - t0.x, y - t0.y) > 10) return; // ήταν scroll
    // Συναρτησιακά: αν στο μεταξύ το πάτημα άνοιξε άλλη ενότητα (π.χ. «Πότε»), μένει ανοιχτή
    setOpenSection((cur) => (cur === 'where' ? null : cur));
  };
  const tapInsideWhere = Platform.OS === 'web' ? ({ onPointerDown: markInside } as object) : { onTouchStart: markInside };
  const tapOutsideWhere =
    Platform.OS === 'web'
      ? ({
          onPointerDown: (e: { nativeEvent: PointerEvent }) => tapDown(e.nativeEvent.pageX, e.nativeEvent.pageY),
          onPointerUp: (e: { nativeEvent: PointerEvent }) => tapUp(e.nativeEvent.pageX, e.nativeEvent.pageY),
        } as object)
      : {
          onTouchStart: (e: GestureResponderEvent) => tapDown(e.nativeEvent.pageX, e.nativeEvent.pageY),
          onTouchEnd: (e: GestureResponderEvent) => tapUp(e.nativeEvent.pageX, e.nativeEvent.pageY),
        };
  const whenOpen = openSection === 'when';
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
  /** Στο τμηματικό κουμπί: σύντομα («📅 15/12») */
  const customShort =
    whenKey === 'custom' && (customDay || o.departAt)
      ? `📅 ${new Date(customDay ? `${customDay}T12:00:00` : o.departAt!).toLocaleDateString(locale, { day: 'numeric', month: 'numeric' })}`
      : `📅 ${t('wizard.otherDay')}`;
  /** «🕘 Ώρα» μόνο όταν διάλεξες μέρα χωρίς ώρα (ή άλλη μέρα, για αλλαγή ώρας) */
  const showTimeChip = whenKey === 'today' || whenKey === 'tomorrow' || whenKey === 'custom';
  const timeChipLabel =
    whenKey === 'custom' && o.departAt
      ? new Date(o.departAt).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      : t('repeat.addTime');
  const whenSummaryBase =
    whenKey === 'now' || whenKey === 'today' || whenKey === 'tonight' || whenKey === 'tomorrow'
      ? t(`wizard.${whenKey}`)
      : whenKey === 'hours'
        ? t(hours === 1 ? 'wizard.inHourOne' : 'wizard.inHoursMany', {
            n: hours.toLocaleString(locale),
          })
        : whenKey === 'custom'
          ? customLabel
          : t('wizard.whenUnset');
  // Με επανάληψη: σύντομα «🔁 Κάθε Τρίτη 21:00» (η μέρα φαίνεται από τον κανόνα)
  const repeatTime = o.departAt ? new Date(o.departAt).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }) : '';
  const whenSummary = repeat
    ? `🔁 ${repeatLabel(t, locale, repeat)}${repeatTime ? ` ${repeatTime}` : whenKey === 'tonight' ? ` · ${t('wizard.tonight')}` : ''}`
    : whenSummaryBase;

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

  const canDirect = (placeMode === 'fixed' || placeMode === 'none') && hasFriends;
  const direct = directAdd && canDirect;

  /** «Για όσους έρχονται»: μετά τη δημιουργία· αν αποτύχει, η συνάντηση μένει (ο διοργανωτής τις ξαναγράφει στη σελίδα της) */
  async function applyNotes(id: string) {
    try {
      await saveOutingNote(id, details.notes);
    } catch (e) {
      Alert.alert(t('common.error'), errorMessage(e));
    }
  }

  /** 🔁 Μετά τη δημιουργία· αν αποτύχει, η συνάντηση μένει (χωρίς επανάληψη) */
  async function applyRepeat(id: string, opts?: { directAdd?: boolean; viaGroups?: string[] }) {
    try {
      await setOutingRepeat(id, repeat!, opts);
    } catch {
      Alert.alert(t('common.error'), t('repeat.setFailed'));
    }
    setRepeat(null);
  }

  async function saveFixed() {
    if (placeMode === 'fixed' && !venue) {
      Alert.alert(t('fixed.needVenue'));
      return;
    }
    setSaving(true);
    const fixedInput = toFixedSaveInput(o.people);
    try {
      const id = await createOuting({
        activity: o.activity,
        category: o.category,
        city: o.city,
        meetAt: o.departAt,
        meetDay,
        meetPart: whenKey === 'tonight' ? 'evening' : undefined,
        respondBy: timer && !direct ? respondByFrom(new Date(), timerMinutes(timer)).toISOString() : undefined,
        hideParticipants,
        directAdd: direct,
        venue: placeMode === 'fixed' ? venue : undefined,
        noPlace: placeMode === 'none',
        ...durationInput,
        ...detailsInput,
        ...fixedInput,
      });
      if (details.notes) await applyNotes(id);
      if (repeat && whenDate) await applyRepeat(id, { directAdd: direct, viaGroups: fixedInput.viaGroups });
      qc.invalidateQueries({ queryKey: outingKeys.mine });
      qc.invalidateQueries({ queryKey: outingKeys.history });
      const invited = hasFriends;
      o.reset();
      setTimer(null);
      setHideParticipants(false);
      setDirectAdd(false);
      setVenue(undefined);
      setDuration(null);
      setDetails({ title: '', description: '', notes: '' });
      setPlaceMode('none');
      if (invited) {
        // Όπως η κανονική πρόσκληση: κλείνει → αρχική
        if (router.canDismiss()) router.dismissAll();
        else router.replace('/(tabs)');
        if (direct) Alert.alert(t('direct.added'), t('direct.addedBody'));
        else Alert.alert(t('wizard.inviteSent'), t('fixed.inviteSentBody'));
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
      if (details.notes) await applyNotes(id);
      if (repeat && whenDate) await applyRepeat(id);
      setTimer(null);
      setHideParticipants(false);
      setDuration(null);
      setDetails({ title: '', description: '', notes: '' });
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
          headerRight: () => <OutingDetailsButton filled={!!(details.title || details.description || details.notes)} onPress={() => setDetailsOpen(true)} />,
        }}
      />
      <OutingDetailsSheet visible={detailsOpen} value={details} onClose={() => setDetailsOpen(false)} onSave={setDetails} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} {...tapOutsideWhere}>
        {/* Το κάτω κουμπί είναι κάτω από τη λίστα (όχι από πάνω της), άρα χωρίς κενό στο τέλος: scroll μόνο αν δεν χωράει */}
        <ScrollView
          showsVerticalScrollIndicator={false}
          showsHorizontalScrollIndicator={false}
          style={{ flex: 1 }}
          contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 4, paddingBottom: 12 }}
          keyboardShouldPersistTaps="handled"
        >
          <FoldLabel
            first
            label={t('wizard.whatFor')}
            summary={activityTitle(t, o.activity, o.category)}
            open={whatOpen}
            onToggle={() => toggleSection('what')}
          />
          {whatOpen ? (
            // Ίδια κουτάκια με την αρχική
            <ActivityTiles
              selected={o.activity}
              onPress={(a) => {
                if (a === o.activity) return hasCategories && setCategoryOpen(true);
                o.setActivity(a);
                if (categoriesFor(a).length) setCategoryOpen(true);
              }}
            />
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

          <FoldLabel label={t('wizard.city')} summary={t(`city.${o.city}`)} open={cityOpen} onToggle={() => toggleSection('city')} />
          {cityOpen ? (
            <Row>
              {CITIES.map((ct) => (
                <Chip key={ct} label={t(`city.${ct}`)} selected={o.city === ct} onPress={() => o.setCity(ct)} />
              ))}
            </Row>
          ) : null}

          <FoldLabel label={t('wizard.when')} summary={whenSummary} unset={!whenKey} open={whenOpen} onToggle={() => toggleSection('when')} />
          {whenOpen ? (
            <View style={{ gap: 8 }}>
              {/* Σήμερα | Αύριο | Σε Ν ώρες ▾ | 📅 Άλλη — ένα τμηματικό κουμπί */}
              <Segmented
                value={whenKey}
                items={[
                  { key: 'today', label: t('wizard.today') },
                  { key: 'tomorrow', label: t('wizard.tomorrow') },
                  {
                    key: 'hours',
                    label: '',
                    node: (
                      <InHoursChip
                        bare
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
                    ),
                  },
                  { key: 'custom', label: customShort },
                ]}
                onPress={(k) => (k === 'custom' ? setCustomOpen(true) : toggleDay(k as 'today' | 'tomorrow'))}
              />
              {/* 🕘 Ώρα (για μέρα χωρίς ώρα) · 🔁 Επανάληψη */}
              {showTimeChip || whenDate ? (
                <Row>
                  {showTimeChip ? <TimeChip label={timeChipLabel} set={whenKey === 'custom' && !!o.departAt} onPress={() => setTimeOpen(true)} /> : null}
                  {whenDate ? <RepeatChip value={repeat} baseDate={whenDate} onChange={setRepeat} /> : null}
                </Row>
              ) : null}
              {repeat?.rule === 'weekly' ? <WeekdayPicker days={repeat.days} onChange={(days) => setRepeat({ rule: 'weekly', days })} /> : null}
              {repeat ? <Text style={{ color: c.muted, fontSize: typeScale.small }}>{t('repeat.hint')}</Text> : null}
            </View>
          ) : null}
          <CustomWhenSheet
            visible={customOpen || timeOpen}
            initial={whenKey === 'custom' ? o.departAt : undefined}
            initialDay={timeOpen ? meetDay : whenKey === 'custom' ? customDay : undefined}
            startWithTime={timeOpen}
            onClose={() => {
              setCustomOpen(false);
              setTimeOpen(false);
            }}
            onConfirm={(v) => {
              setCustomOpen(false);
              setTimeOpen(false);
              setWhenKey('custom');
              // Χωρίς ώρα → μόνο μέρα· αλλιώς συγκεκριμένη ώρα
              setCustomDay(v.day);
              o.setDepartAt(v.iso);
            }}
          />

          {/* «Πού;» — δίκαιο σημείο (αλγόριθμος) · διαλέγω εγώ το μέρος · χωρίς μέρος */}
          <View {...tapInsideWhere}>
            <FoldLabel
              label={t('fixed.where')}
              summary={placeMode === 'fair' ? `⚖️ ${t('fixed.fairTitle')}` : placeMode === 'fixed' ? `📍 ${t('fixed.title')}` : `🤝 ${t('fixed.noneTitle')}`}
              open={whereOpen}
              onToggle={() => toggleSection('where')}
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
          </View>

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
            {/* Πρόσκληση: φίλοι & ομάδα (pop-up με αναζήτηση) · δεξιά προσθήκη ατόμου χειροκίνητα */}
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <InviteTile icon="people" label={t('wizard.inviteFriends')} onPress={() => setPickerOpen('friends')} />
              <InviteTile icon="people-circle" label={t('wizard.inviteGroupShort')} onPress={() => setPickerOpen('groups')} />
              <InviteTile icon="person-add-outline" label={t('wizard.addPerson')} onPress={() => o.addPerson()} />
            </View>
            {!me ? (
              <Body muted style={{ fontSize: 12 }}>
                {t('wizard.signInToInvite')}
              </Body>
            ) : null}

            {/* Όσοι προσκλήθηκαν (φίλοι & ομάδες), με − για αφαίρεση */}
            <InvitedList me={me} fixed={fixedPlace} onEdit={setPickerOpen} onPeek={setInvitedPeek} />

            {/* Έντονο: φέρνει νέους χρήστες */}
            <Button title={copied ? t('wizard.inviteCopied') : t('wizard.inviteToApp')} onPress={invite} />
          </View>
          {/* Επιπλέον ρυθμίσεις — μαζεμένες· πάτημα → ανοίγουν από κάτω */}
          <Pressable
            onPress={() => toggleSection('extra')}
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
            {!extraOpen && (timer || hideParticipants || duration || direct) ? (
              <Body style={{ color: c.primary, fontWeight: '600' }}>
                {[
                  direct ? '✅' : null,
                  timer && !direct ? `⏳ ${timerLabel(timer)}` : null,
                  duration ? `⏱ ${durationLabel(t, duration, locale)}` : null,
                  hideParticipants ? '🙈' : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </Body>
            ) : null}
            <Ionicons name={extraOpen ? 'chevron-up' : 'chevron-down'} size={18} color={c.muted} />
          </Pressable>
          {extraOpen ? (
            <View style={{ paddingTop: 12, paddingHorizontal: 4 }}>
              {/* ✅ Βάλε τους κατευθείαν — μόνο «Διαλέγω εγώ» / «Χωρίς μέρος» με φίλους */}
              {canDirect ? (
                <>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                    <View style={{ flex: 1 }}>
                      <Body style={{ fontWeight: '600' }}>✅ {t('direct.title')}</Body>
                      <Body muted style={{ marginTop: 2, fontSize: 13 }}>
                        {t('direct.hint')}
                      </Body>
                    </View>
                    <Switch
                      value={directAdd}
                      onValueChange={setDirectAdd}
                      trackColor={{ true: c.primary, false: c.border }}
                      thumbColor="#fff"
                      {...(Platform.OS === 'web' ? ({ activeThumbColor: '#fff', activeTrackColor: c.primary } as object) : {})}
                      accessibilityLabel={t('direct.title')}
                    />
                  </View>
                  <View style={{ height: 1, backgroundColor: c.border, marginVertical: 14 }} />
                </>
              ) : null}
              <Body style={{ fontWeight: '600', opacity: direct ? 0.45 : 1 }}>⏳ {t('timer.title')}</Body>
              <Body muted style={{ marginTop: 2, marginBottom: 8, fontSize: 13 }}>
                {direct ? t('direct.noTimer') : t('timer.hint')}
              </Body>
              {!direct ? <TimerField value={timer} onPress={() => setTimerOpen(true)} /> : null}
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
        </ScrollView>

        {/* Κάτω κουμπί:
            φίλοι/ομάδα → «Στείλε πρόσκληση» (δηλώνουν μόνοι τους)·
            μόνο χειροκίνητα άτομα με διευθύνσεις → «Βρες το δίκαιο σημείο»· αλλιώς τίποτα */}
        {fixedPlace ? (
          // «Διαλέγω εγώ» (μόλις οριστεί το μέρος) / «Χωρίς μέρος»: και μόνος σου — καλείς φίλους μετά
          placeMode === 'none' || venue ? (
            <View
              style={{
                padding: 16,
                gap: 8,
                backgroundColor: c.bg,
              }}
            >
              {me ? (
                <Button
                  title={hasFriends ? (direct ? t('direct.addThem') : t('wizard.sendInvite')) : t('wizard.createOuting')}
                  onPress={saveFixed}
                  loading={saving}
                />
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
        <InvitedPeek me={me} visible={invitedPeek} />
      </KeyboardAvoidingView>

      <FriendsPopup visible={pickerOpen === 'friends'} me={me} onClose={() => setPickerOpen(null)} />
      <GroupsPopup visible={pickerOpen === 'groups'} me={me} onClose={() => setPickerOpen(null)} />
    </Screen>
  );
}

/** Τίτλος ενότητας που ανοιγοκλείνει: όνομα αριστερά, τρέχουσα επιλογή + βελάκι δεξιά */
/** Τμηματικό κουμπί (μία επιλογή): Σήμερα | Αύριο | Σε Ν ώρες ▾ | 📅 */
function Segmented<K extends string>({
  items,
  value,
  onPress,
}: {
  /** node: δικό του περιεχόμενο (π.χ. «Σε 1 ώρα ▾» με dropdown) */
  items: { key: K; label: string; node?: ReactNode }[];
  value: string | null;
  onPress: (k: K) => void;
}) {
  const c = useTheme();
  return (
    <View style={{ flexDirection: 'row', backgroundColor: c.chip, borderRadius: 999, padding: 3 }} accessibilityRole="radiogroup">
      {items.map((it) => {
        const on = it.key === value;
        if (it.node)
          return (
            <View key={it.key} style={{ flex: 1.25 }}>
              {it.node}
            </View>
          );
        return (
          <Pressable
            key={it.key}
            onPress={() => onPress(it.key)}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            style={({ pressed }) => ({
              flex: 1,
              alignItems: 'center',
              paddingVertical: 7,
              paddingHorizontal: 4,
              borderRadius: 999,
              backgroundColor: on ? c.primary : pressed ? c.border : 'transparent',
            })}
          >
            <Text
              style={{ color: on ? c.primaryText : c.text, fontWeight: on ? '700' : '500', fontSize: 14 }}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.8}
            >
              {it.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** «🕘 Ώρα» / «🕘 21:00» — ανοίγει το ημερολόγιο στη μέρα που διάλεξες, με ώρα */
function TimeChip({ label, set, onPress }: { label: string; set: boolean; onPress: () => void }) {
  const c = useTheme();
  const fg = set ? c.primaryText : c.text;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        borderRadius: 999,
        paddingVertical: 7,
        paddingHorizontal: 12,
        backgroundColor: set ? c.primary : c.chip,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <Ionicons name="time-outline" size={16} color={fg} />
      <Text style={{ color: fg, fontWeight: set ? '600' : '400', fontSize: typeScale.small }}>{label}</Text>
    </Pressable>
  );
}

function FoldLabel({
  first,
  label,
  summary,
  unset,
  open,
  onToggle,
}: {
  /** Η πρώτη ενότητα: χωρίς μεγάλο κενό από πάνω */
  first?: boolean;
  label: string;
  summary: string;
  unset?: boolean;
  open: boolean;
  onToggle: () => void;
}) {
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
        marginTop: first ? space.md : space.xl,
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
      {/* Πιο «σφιχτή» κάρτα: λιγότερο κενό γύρω γύρω */}
      <Card style={{ paddingVertical: 4, paddingHorizontal: 12 }}>
        {optional ? (
          <ToggleLabel first label={t('wizard.myFrom')} value={on} onChange={onToggle} />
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
  first,
}: {
  /** Πρώτη γραμμή μέσα σε κάρτα: χωρίς κενό από πάνω */
  first?: boolean;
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
        marginTop: first ? 0 : 12,
        marginBottom: first && !value ? 0 : 6,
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
        // Μέσα σε «σφιχτή» κάρτα: λίγο μικρότερος διακόπτης (στο Android ο διακόπτης έχει από μόνος του ψηλό περιθώριο)
        style={first ? { transform: [{ scale: 0.85 }], marginVertical: Platform.OS === 'web' ? 0 : -8 } : undefined}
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
        // Πλάτος ανάλογο του κειμένου (το «Χειροκίνητα» παίρνει περισσότερο), ο υπόλοιπος χώρος μοιράζεται
        flexGrow: 1,
        flexShrink: 1,
        flexBasis: 'auto',
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 5,
        paddingVertical: 9,
        paddingHorizontal: 6,
        borderRadius: 12,
        borderWidth: 1.5,
        borderColor: disabled ? c.border : c.primary,
        borderStyle: disabled ? 'dashed' : 'solid',
        backgroundColor: pressed ? c.chip : c.card,
      })}
    >
      <Ionicons name={icon} size={18} color={disabled ? c.muted : c.primary} />
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.8}
        style={{
          flexShrink: 1,
          fontWeight: '700',
          fontSize: 14,
          textAlign: 'center',
          color: disabled ? c.muted : c.text,
        }}
      >
        {label}
      </Text>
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
      searchPlaceholder={t('invite.searchFriends')}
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

/**
 * Pop-up «Ομάδα»: πάνω οι ομάδες με +, κάτω η πρόσκληση με −.
 * Πάτημα στο όνομα μιας ομάδας → τα μέλη της, για να καλέσεις μόνο όσους θέλεις (π.χ. 5 από τους 10).
 */
function GroupsPopup({ visible, me, onClose }: { visible: boolean; me?: string; onClose: () => void }) {
  const { t } = useTranslation();
  const o = useOuting();
  const q = useMyGroups(me);
  const groups = q.data ?? [];
  // Ομάδα → ποια μέλη καλούνται (λείπει = όλα)
  const [subsets, setSubsets] = useState<Record<string, string[]>>({});
  const [membersOf, setMembersOf] = useState<{ id: string; picked: string[]; setPicked: (ids: string[]) => void } | null>(null);

  // Κάθε άνοιγμα: από τις ήδη προσκεκλημένες ομάδες (μερικώς ή ολόκληρες)
  useEffect(() => {
    if (!visible) return;
    const next: Record<string, string[]> = {};
    for (const g of o.invitedGroups) {
      const full = groups.find((x) => x.id === g.id);
      if (full && g.members.length < full.members.length) next[g.id] = g.members.map((m) => m.id);
    }
    setSubsets(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const membersLine = (g: FriendGroup) => {
    if (!g.members.length) return t('invite.emptyGroup');
    const sub = subsets[g.id];
    const names = g.members.filter((m) => !sub || sub.includes(m.id)).map((m) => m.display_name);
    return sub ? `${t('invite.someOf', { count: sub.length, total: g.members.length })} · ${names.join(', ')}` : names.join(', ');
  };
  const group = membersOf ? groups.find((g) => g.id === membersOf.id) : undefined;

  return (
    <>
      <InvitePicker
        visible={visible}
        title={`👪 ${t('wizard.inviteGroupShort')}`}
        loading={!!me && q.isLoading}
        emptyText={me ? t('invite.noGroups') : t('wizard.signInToInvite')}
        searchPlaceholder={t('invite.searchGroups')}
        items={groups.map((g) => ({ id: g.id, title: g.name, subtitle: membersLine(g), emoji: '👪' }))}
        selected={o.invitedGroups.map((g) => g.id)}
        onItemPress={(id, picked, setPicked) => setMembersOf({ id, picked, setPicked })}
        onClose={onClose}
        onConfirm={(ids) => {
          o.setInvites(
            directFriends(o.people),
            groups
              .filter((g) => ids.includes(g.id))
              .map((g) => (subsets[g.id] ? { ...g, members: g.members.filter((m) => subsets[g.id]!.includes(m.id)) } : g)),
            me,
          );
          onClose();
        }}
      />
      {/* Μέλη μιας ομάδας: + όσους θέλεις */}
      <InvitePicker
        visible={visible && !!group}
        title={`👪 ${group?.name ?? ''}`}
        emptyText={t('invite.noMembers')}
        searchPlaceholder={t('invite.searchMembers')}
        items={(group?.members ?? []).map((m) => ({ id: m.id, title: m.display_name, subtitle: m.username ? `@${m.username}` : undefined, emoji: '👤' }))}
        // Ήδη επιλεγμένη ομάδα: όσα μέλη καλούνται τώρα (όλα αν δεν έχει περιοριστεί) · αλλιώς κανένα
        selected={group && membersOf?.picked.includes(group.id) ? (subsets[group.id] ?? group.members.map((m) => m.id)) : []}
        onClose={() => setMembersOf(null)}
        onConfirm={(ids) => {
          if (group && membersOf) {
            const all = ids.length === group.members.length;
            setSubsets(({ [group.id]: _, ...rest }) => (ids.length && !all ? { ...rest, [group.id]: ids } : rest));
            const others = membersOf.picked.filter((x) => x !== group.id);
            membersOf.setPicked(ids.length ? [...others, group.id] : others);
          }
          setMembersOf(null);
        }}
      />
    </>
  );
}

/** Λίστα προσκεκλημένων κάτω από τα κουμπιά: ομάδες (με τα μέλη) και μεμονωμένοι φίλοι, με − */
/**
 * Όλη η λίστα των προσκεκλημένων, όσο κρατάς πατημένο. Επικάλυψη μέσα στην οθόνη (όχι Modal, που θα «έκλεβε»
 * το άγγιγμα και θα έκλεινε αμέσως) και χωρίς pointerEvents — το άφημα του δαχτύλου πάει στη λίστα από κάτω.
 */
function InvitedPeek({ me, visible }: { me?: string; visible: boolean }) {
  const { t } = useTranslation();
  const c = useTheme();
  const { rows, total } = useInvitedRows(me);
  if (!visible || !rows.length) return null;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, justifyContent: 'center', padding: space.xl }}>
      <BlurBackdrop inPage inPageOverlay="rgba(0,0,0,0.45)" />
      <View style={{ backgroundColor: c.card, borderRadius: 16, padding: space.lg, maxHeight: '85%', width: '100%', maxWidth: 420, alignSelf: 'center' }}>
        <Body style={{ fontWeight: '700', marginBottom: 6 }}>{t('invite.invited', { count: total })}</Body>
        <View style={{ overflow: 'hidden', flexShrink: 1 }}>
          {rows.map((r) => (
            <View key={r.key} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 7 }}>
              {r.avatar}
              <View style={{ flex: 1 }}>
                <Body style={{ fontWeight: '600' }}>{r.title}</Body>
                {r.subtitle ? (
                  <Body muted style={{ fontSize: 12 }}>
                    {r.subtitle}
                  </Body>
                ) : null}
              </View>
            </View>
          ))}
        </View>
      </View>
    </View>
  );
}

/** Λίστα «Προσκεκλημένοι»: ύψος γραμμής και πόσες φαίνονται πριν το scroll */
const INVITED_ROW_H = 50;
const INVITED_VISIBLE = 4;

/** Οι προσκεκλημένοι ως γραμμές: πρώτα οι ομάδες (με τα μέλη), μετά οι μεμονωμένοι φίλοι */
function useInvitedRows(me?: string) {
  const { t } = useTranslation();
  const o = useOuting();
  const direct = o.people.filter((p) => p.userId && !p.isMe && p.direct);
  // Φωτογραφίες προφίλ: από τη λίστα φίλων (και τα μέλη των ομάδων)
  const friendsQ = useFriendships(me);
  const avatars = new Map<string, string | null | undefined>();
  for (const f of acceptedFriends(friendsQ.data, me)) avatars.set(f.id, f.avatar_url);
  for (const g of o.invitedGroups) for (const m of g.members) if (!avatars.get(m.id)) avatars.set(m.id, m.avatar_url);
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
  return { rows, total };
}

function InvitedList({
  me,
  fixed,
  onEdit,
  onPeek,
}: {
  me?: string;
  fixed?: boolean;
  onEdit: (which: 'friends' | 'groups') => void;
  /** Παρατεταμένο πάτημα → true (pop-up με όλη τη λίστα) · άφημα → false */
  onPeek: (on: boolean) => void;
}) {
  const { t } = useTranslation();
  const c = useTheme();
  const { rows, total } = useInvitedRows(me);
  const [atEnd, setAtEnd] = useState(false);
  if (!rows.length) return null;
  const hold = { onLongPress: () => onPeek(true), onPressOut: () => onPeek(false), delayLongPress: 350 };

  return (
    <Pressable {...hold} accessibilityHint={t('invite.holdToSee')}>
      <Card style={{ marginBottom: 0 }}>
        <Body style={{ fontWeight: '700', marginBottom: 4 }}>{t('invite.invited', { count: total })}</Body>
        {/* Ως 5 γραμμές (πρώτα οι ομάδες, μετά οι φίλοι)· οι υπόλοιποι με scroll μέσα στο πλαίσιο */}
        <ScrollView
          showsVerticalScrollIndicator={false}
          showsHorizontalScrollIndicator={false}
          style={[{ maxHeight: INVITED_ROW_H * INVITED_VISIBLE, flexGrow: 0 }, Platform.OS === 'web' ? ({ overscrollBehavior: 'contain' } as object) : null]}
          nestedScrollEnabled
          persistentScrollbar
          onScroll={(e) => setAtEnd(e.nativeEvent.contentOffset.y + e.nativeEvent.layoutMeasurement.height >= e.nativeEvent.contentSize.height - 4)}
          scrollEventThrottle={50}
        >
          {rows.map((r) => (
            <View
              key={r.key}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 10,
                height: INVITED_ROW_H,
              }}
            >
              {r.avatar}
              <Pressable style={{ flex: 1 }} onPress={() => onEdit(r.edit)} {...hold} accessibilityRole="button">
                <Text style={{ fontWeight: '600', color: c.text }} numberOfLines={1}>
                  {r.title}
                </Text>
                {r.subtitle ? (
                  <Text style={{ fontSize: 12, color: c.muted }} numberOfLines={1}>
                    {r.subtitle}
                  </Text>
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
        </ScrollView>
        {rows.length > INVITED_VISIBLE && !atEnd ? (
          <Body muted style={{ fontSize: 12, marginTop: 2 }}>
            ↓ {t('invite.moreBelow', { count: rows.length - INVITED_VISIBLE })}
          </Body>
        ) : null}
        <Body muted style={{ fontSize: 12, marginTop: 4 }}>
          {t(fixed ? 'invite.fixedNote' : 'invite.declareNote')}
        </Body>
      </Card>
    </Pressable>
  );
}
