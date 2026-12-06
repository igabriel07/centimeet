/**
 * «Διαλέγω εγώ το μέρος»: ο διοργανωτής ορίζει το μαγαζί/σημείο από πριν.
 *  - Μαγαζιά της κατηγορίας στο κέντρο της πόλης: ☰ λίστα (με αναζήτηση όταν είναι πολλά) ή 🗺️ χάρτης
 *    (π.χ. καφέ = πολλά → αναζήτηση + χάρτης · σινεμά = λίγα → αρκεί η λίστα)
 *  - Ή οποιαδήποτε διεύθυνση / πινέζα στον χάρτη / η τοποθεσία μου (PlaceSearch)
 */
import type { Activity, CategorySelection, CityId, FixedVenue, LatLng, PlaceSuggestion, PlaceSuggestionKind, Venue } from '@centimeet/shared';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQueries, useQuery } from '@tanstack/react-query';
import { useMemo, useState, type ComponentProps } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import MapView, { Marker } from 'react-native-maps';
import { api } from '@/lib/api';
import { openInGoogleMaps } from '@/lib/parking';
import { useAddressSearch } from '@/lib/useAddressSearch';
import { fullAddressOf, useLocalized } from '@/lib/fullAddress';
import { VenueAddress } from './VenueAddress';
import { radius, typeScale } from '@/theme';
import { OsmAttribution } from './OsmAttribution';
import { AppText as Text, Body, Input, useTheme } from './ui';

export const venueFromPlace = (v: Venue): FixedVenue => ({
  id: v.id,
  name: v.name,
  address: v.address,
  location: v.location,
  rating: v.rating,
  ratingCount: v.ratingCount,
});

/** ★ 4.7 (2,1k) */
export function ratingText(rating?: number, count?: number) {
  if (rating == null) return '';
  const n = count == null ? '' : count >= 1000 ? ` (${(count / 1000).toFixed(1).replace('.0', '')}k)` : ` (${count})`;
  return `★ ${rating.toFixed(1)}${n}`;
}

/** Πόσες προτάσεις φαίνονται πριν το «Δείξε περισσότερα» (και πόσες προστίθενται κάθε φορά) */
const PAGE = 5;

const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

type Item = { key: string; kind: PlaceSuggestionKind; venue?: Venue; sug?: PlaceSuggestion };
const KIND_ICON: Record<PlaceSuggestionKind, ComponentProps<typeof Ionicons>['name']> = {
  place: 'storefront-outline',
  address: 'location-outline',
  area: 'map-outline',
};

/**
 * Ενιαία αναζήτηση: μαγαζιά (της κατηγορίας) + διευθύνσεις + περιοχές, με μικρή ένδειξη δεξιά (μέρος/διεύθυνση/περιοχή).
 *  - Κενή αναζήτηση: «Προτάσεις» = μαγαζιά στο κέντρο (ή στην περιοχή που διάλεξες)
 *  - Πληκτρολόγηση: οι «Προτάσεις» αλλάζουν δυναμικά
 *  - Περιοχή → τα μαγαζιά της περιοχής · μαγαζί/διεύθυνση → επιλογή
 *  - 🗺️ δεξιά από την αναζήτηση: χάρτης με ό,τι βρέθηκε (μαγαζί ή μαγαζιά της περιοχής)· τίποτα → μήνυμα
 */
export function FixedPlacePicker({
  city,
  activity,
  category,
  value,
  onChange,
}: {
  city: CityId;
  activity: Activity;
  category?: CategorySelection;
  value?: FixedVenue;
  onChange: (v: FixedVenue | undefined) => void;
}) {
  const { t, i18n } = useTranslation();
  const c = useTheme();
  const venueActivity = activity === 'spot' ? null : activity;
  const addr = useAddressSearch(city);
  const query = addr.query;
  const [view, setView] = useState<'list' | 'map'>('list');
  const [shown, setShown] = useState(PAGE);
  /** Πινέζα που πατήθηκε στον χάρτη (μαγαζί ή διεύθυνση/περιοχή) */
  const [focused, setFocused] = useState<Item | null>(null);
  /** Περιοχή που διάλεξε (αναζήτηση) → μαγαζιά γύρω της */
  const [area, setArea] = useState<{ label: string; center: LatLng } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const popular = useQuery({
    queryKey: ['popular', city, activity, category ?? null, i18n.language],
    enabled: !!venueActivity && !value && !area,
    staleTime: 30 * 60_000,
    queryFn: () => api.popularVenues({ city, activity: venueActivity!, category }),
  });
  const nearby = useQuery({
    queryKey: ['nearby', city, activity, category ?? null, area?.center.lat, area?.center.lng, i18n.language],
    enabled: !!venueActivity && !value && !!area,
    staleTime: 30 * 60_000,
    queryFn: () => api.nearbyVenues({ city, activity: venueActivity!, category, lat: area!.center.lat, lng: area!.center.lng }),
  });
  const source = area ? nearby : popular;
  const venues = useMemo(() => (venueActivity ? (source.data?.venues ?? []) : []), [venueActivity, source.data]);

  const q = norm(query.trim());
  const venueMatches = useMemo(() => (q ? venues.filter((v) => norm(`${v.name} ${v.address ?? ''}`).includes(q)) : venues), [venues, q]);
  const items: Item[] = useMemo(() => {
    const vs: Item[] = venueMatches.map((v) => ({ key: `v:${v.id}`, kind: 'place', venue: v }));
    if (!q) return vs;
    const names = new Set(venueMatches.map((v) => norm(v.name)));
    const ss: Item[] = addr.results.filter((s) => !names.has(norm(s.mainText))).map((s) => ({ key: `s:${s.placeId}`, kind: s.kind ?? 'address', sug: s }));
    return [...vs, ...ss];
  }, [venueMatches, addr.results, q]);

  // 🗺️ Στον χάρτη: ακριβώς οι προτάσεις της λίστας — για διευθύνσεις/περιοχές χρειάζονται συντεταγμένες
  const sugIds = view === 'map' ? items.flatMap((it) => (it.sug ? [it.sug.placeId] : [])) : [];
  const resolved = useQueries({
    queries: sugIds.map((id) => ({ queryKey: ['resolve', id], staleTime: Infinity, queryFn: () => api.resolvePlace(id, 'map') })),
  });
  const locOf = (it: Item): LatLng | undefined => it.venue?.location ?? resolved[sugIds.indexOf(it.sug?.placeId ?? '')]?.data?.location;

  if (value) return <ChosenVenue venue={value} onChange={() => onChange(undefined)} />;

  const typing = (text: string) => {
    addr.setQuery(text);
    setShown(PAGE);
    setMsg(null);
    setFocused(null);
  };
  /** Επιλογή μαγαζιού — αποθηκεύεται με πλήρη διεύθυνση (οδός, περιοχή, πόλη, ΤΚ) */
  const pickVenue = async (v: Venue) => {
    setFocused(null);
    setBusy(true);
    const address = await fullAddressOf(v);
    setBusy(false);
    onChange({ ...venueFromPlace(v), address });
  };
  /** Περιοχή (ή διεύθυνση για τον χάρτη) → μαγαζιά γύρω από το σημείο */
  const openArea = async (s: PlaceSuggestion, toMap: boolean) => {
    setBusy(true);
    const pl = await addr.pick(s);
    setBusy(false);
    if (!pl) return;
    setArea({ label: s.mainText, center: pl.location });
    setShown(PAGE);
    setFocused(null);
    if (toMap) setView('map');
  };
  const tapItem = async (it: Item) => {
    if (it.venue) return pickVenue(it.venue);
    const s = it.sug!;
    if (it.kind === 'area' && venueActivity) return openArea(s, false);
    // Μέρος / διεύθυνση → αυτό είναι το σημείο συνάντησης
    setBusy(true);
    const pl = await addr.pick(s);
    setBusy(false);
    // Διεύθυνση χωρίς να επαναλαμβάνεται το όνομα (π.χ. «Σόλωνος 40, Αθήνα 106 71»)
    if (pl) onChange({ id: pl.placeId, name: pl.name, address: s.secondaryText || pl.address, location: pl.location });
  };
  /**
   * 🗺️ Χάρτης (ξανά πάτημα → πίσω στη λίστα): κενή αναζήτηση → οι προτάσεις στον χάρτη·
   * αλλιώς ό,τι βρέθηκε (τα μαγαζιά που ταιριάζουν, ή τα μαγαζιά γύρω από την περιοχή/διεύθυνση).
   */
  const pressMap = async () => {
    setMsg(null);
    if (view === 'map') {
      setView('list');
      return;
    }
    if (q && !items.length) {
      if (addr.loading) setMsg(t('fixed.searching'));
      return;
    }
    // Ένα μόνο αποτέλεσμα → ήδη επιλεγμένο στον χάρτη
    setFocused(q && items.length === 1 ? items[0]! : null);
    setView('map');
  };
  /** Το κουμπί του χάρτη κρύβεται μόνο όταν αυτό που γράφεις δεν ταιριάζει με τίποτα */
  const noMatch = !!q && !addr.loading && !items.length;

  const mapItems = items.filter((it) => locOf(it));
  const showMap = view === 'map' && (mapItems.length > 0 || resolved.some((r) => r.isLoading));
  // Ο χάρτης χωράει όλες τις πινέζες
  const pts = mapItems.map((it) => locOf(it)!);
  const region = pts.length
    ? (() => {
        const lats = pts.map((p) => p.lat);
        const lngs = pts.map((p) => p.lng);
        const [minLat, maxLat, minLng, maxLng] = [Math.min(...lats), Math.max(...lats), Math.min(...lngs), Math.max(...lngs)];
        return {
          latitude: (minLat + maxLat) / 2,
          longitude: (minLng + maxLng) / 2,
          latitudeDelta: Math.max(0.01, (maxLat - minLat) * 1.5),
          longitudeDelta: Math.max(0.01, (maxLng - minLng) * 1.5),
        };
      })()
    : null;

  return (
    <View style={{ gap: 10 }}>
      {/* Αναζήτηση + 🗺️ */}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Input value={query} onChangeText={typing} placeholder={t(venueActivity ? 'fixed.searchAll' : 'fixed.searchSpot')} autoCorrect={false} />
        </View>
        {venueActivity && !noMatch && (venues.length || q) ? (
          <Pressable
            onPress={pressMap}
            accessibilityRole="button"
            accessibilityLabel={t('fixed.view_map')}
            style={({ pressed }) => [
              st.mapBtn,
              { backgroundColor: showMap ? c.primary : c.chip, borderColor: showMap ? c.primary : c.border, opacity: pressed ? 0.8 : 1 },
            ]}
          >
            <Ionicons name="map-outline" size={22} color={showMap ? c.primaryText : c.text} />
          </Pressable>
        ) : null}
      </View>
      {msg ? (
        <View style={[st.msg, { backgroundColor: c.chip }]}>
          <Ionicons name="information-circle-outline" size={18} color={c.muted} />
          <Text style={{ flex: 1, color: c.text, fontSize: typeScale.small }}>{msg}</Text>
        </View>
      ) : null}

      {/* Τίτλος «Προτάσεις» (+ η περιοχή, με ✕) */}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <Text style={{ color: c.muted, fontWeight: '700', fontSize: 12, letterSpacing: 0.6, textTransform: 'uppercase' }}>{t('fixed.suggestions')}</Text>
        {area ? (
          <Pressable
            onPress={() => {
              setArea(null);
              setFocused(null);
              setShown(PAGE);
            }}
            accessibilityRole="button"
            accessibilityLabel={`${area.label} ✕`}
            style={[st.areaChip, { backgroundColor: c.chip }]}
          >
            <Ionicons name="map-outline" size={13} color={c.primary} />
            <Text style={{ color: c.text, fontSize: 12, fontWeight: '600' }} numberOfLines={1}>
              {area.label}
            </Text>
            <Ionicons name="close" size={14} color={c.muted} />
          </Pressable>
        ) : null}
        {busy || (q && addr.loading) || source.isLoading ? <ActivityIndicator size="small" /> : null}
      </View>

      {source.isError ? <Body muted>{t('fixed.popularError')}</Body> : null}
      {source.data && !venues.length && !q ? <Body muted>{t(area ? 'fixed.areaEmpty' : 'fixed.popularEmpty')}</Body> : null}
      {noMatch ? <Body muted>{t('fixed.nothingFound', { q: query.trim() })}</Body> : null}

      {showMap ? (
        <View style={[st.mapBox, { borderColor: c.border }]}>
          {region ? (
            <MapView key={`${area?.center.lat ?? 'c'}:${q}:${mapItems.length}`} style={{ flex: 1 }} initialRegion={region} onPress={() => setFocused(null)}>
              {mapItems.map((it) => {
                const p = locOf(it)!;
                return (
                  <Marker
                    key={it.key}
                    coordinate={{ latitude: p.lat, longitude: p.lng }}
                    title={it.venue?.name ?? it.sug?.mainText}
                    // Μαγαζιά: πορτοκαλί · διευθύνσεις/περιοχές: μπλε · επιλεγμένο: το χρώμα της εφαρμογής
                    pinColor={focused?.key === it.key ? c.primary : it.venue ? c.venue : c.person}
                    onPress={() => setFocused(it)}
                  />
                );
              })}
            </MapView>
          ) : (
            <ActivityIndicator style={{ flex: 1 }} />
          )}
          {focused ? (
            <View style={[st.mapCard, { backgroundColor: c.card, borderColor: c.border }]}>
              <View style={{ flex: 1 }}>
                <Text style={{ color: c.text, fontWeight: '700' }} numberOfLines={1}>
                  {focused.venue?.name ?? focused.sug?.mainText}
                </Text>
                {focused.venue ? (
                  <VenueAddress venue={focused.venue} hideIf={focused.venue.name} style={{ color: c.muted, fontSize: typeScale.small }} numberOfLines={1} />
                ) : (
                  <Text style={{ color: c.muted, fontSize: typeScale.small }} numberOfLines={1}>
                    {[t(`fixed.kind_${focused.kind}`), focused.sug?.secondaryText].filter(Boolean).join(' · ')}
                  </Text>
                )}
              </View>
              <Pressable onPress={() => tapItem(focused)} accessibilityRole="button" style={[st.pickBtn, { backgroundColor: c.primary }]}>
                <Text style={{ color: c.primaryText, fontWeight: '700' }}>
                  {t(focused.kind === 'area' && venueActivity ? 'fixed.areaShops' : 'fixed.pick')}
                </Text>
              </Pressable>
            </View>
          ) : (
            <View style={[st.mapHint, { backgroundColor: c.card }]}>
              <Text style={{ color: c.muted, fontSize: 12 }}>{t('fixed.tapPin')}</Text>
            </View>
          )}
        </View>
      ) : (
        <View>
          {items.slice(0, shown).map((it, i) => {
            const name = it.venue?.name ?? it.sug!.mainText;
            const sub = it.sug?.secondaryText;
            return (
              <Pressable
                key={it.key}
                onPress={() => tapItem(it)}
                accessibilityRole="button"
                accessibilityLabel={`${name} · ${t(`fixed.kind_${it.kind}`)}`}
                style={({ pressed }) => ({
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 10,
                  paddingVertical: 10,
                  borderTopWidth: i ? 1 : 0,
                  borderTopColor: c.border,
                  opacity: pressed ? 0.6 : 1,
                })}
              >
                <Ionicons name={KIND_ICON[it.kind]} size={20} color={c.primary} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={{ color: c.text, fontWeight: '600' }} numberOfLines={1}>
                    {name}
                  </Text>
                  {it.venue ? (
                    <VenueAddress venue={it.venue} hideIf={it.venue.name} style={{ color: c.muted, fontSize: typeScale.small }} numberOfLines={1} />
                  ) : sub ? (
                    <Text style={{ color: c.muted, fontSize: typeScale.small }} numberOfLines={1}>
                      {sub}
                    </Text>
                  ) : null}
                </View>
                <View style={{ alignItems: 'flex-end', gap: 2 }}>
                  <Text style={{ color: c.muted, fontSize: 11 }}>{t(`fixed.kind_${it.kind}`)}</Text>
                  {it.venue?.rating != null ? (
                    <Text style={{ color: c.warn, fontWeight: '700', fontSize: 11 }}>{ratingText(it.venue.rating, it.venue.ratingCount)}</Text>
                  ) : null}
                </View>
              </Pressable>
            );
          })}
          {/* Δείξε περισσότερα (+5) · Δείξε λιγότερα (πίσω στις 5) */}
          {items.length > PAGE ? (
            <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 24 }}>
              {items.length > shown ? (
                <Pressable onPress={() => setShown((n) => n + PAGE)} accessibilityRole="button" style={{ paddingVertical: 10 }}>
                  <Text style={{ color: c.primary, fontWeight: '600' }}>{t('fixed.showMore', { count: items.length - shown })}</Text>
                </Pressable>
              ) : null}
              {shown > PAGE ? (
                <Pressable onPress={() => setShown(PAGE)} accessibilityRole="button" style={{ paddingVertical: 10 }}>
                  <Text style={{ color: c.muted, fontWeight: '600' }}>{t('fixed.showLess')}</Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}
        </View>
      )}
      {venues.some((v) => v.fromOsm || v.source === 'osm') ? <OsmAttribution /> : null}
    </View>
  );
}

/** Το μέρος που επιλέχθηκε (κάρτα) — με «Αλλαγή» ή «Google Maps» */
export function ChosenVenue({ venue, onChange }: { venue: FixedVenue; onChange?: () => void }) {
  const { t } = useTranslation();
  const loc = useLocalized();
  const c = useTheme();
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        padding: 12,
        borderRadius: radius.md,
        borderWidth: 1.5,
        borderColor: c.primary,
        backgroundColor: c.card,
      }}
    >
      <Ionicons name="location" size={24} color={c.primary} />
      <View style={{ flex: 1 }}>
        <Text style={{ color: c.text, fontWeight: '700', fontSize: 16 }}>{loc(venue.name)}</Text>
        <VenueAddress venue={venue} hideIf={venue.name} style={{ color: c.muted, fontSize: typeScale.small }} />
        {venue.rating != null ? (
          <Text style={{ color: c.warn, fontWeight: '700', fontSize: typeScale.small, marginTop: 2 }}>{ratingText(venue.rating, venue.ratingCount)}</Text>
        ) : null}
      </View>
      {onChange ? (
        <Pressable onPress={onChange} hitSlop={10} accessibilityRole="button">
          <Text style={{ color: c.primary, fontWeight: '600' }}>{t('place.change')}</Text>
        </Pressable>
      ) : (
        <Pressable onPress={() => openInGoogleMaps(venue.location)} hitSlop={10} accessibilityRole="link" accessibilityLabel={t('fixed.openMaps')}>
          <Ionicons name="open-outline" size={20} color={c.primary} />
        </Pressable>
      )}
    </View>
  );
}

const st = StyleSheet.create({
  mapBox: { height: 320, borderRadius: radius.md, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth },
  mapCard: {
    position: 'absolute',
    left: 8,
    right: 8,
    bottom: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  mapHint: { position: 'absolute', alignSelf: 'center', bottom: 8, paddingVertical: 4, paddingHorizontal: 10, borderRadius: 999 },
  pickBtn: { paddingVertical: 8, paddingHorizontal: 14, borderRadius: 999 },
  mapBtn: { width: 48, height: 48, borderRadius: radius.md, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  msg: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, borderRadius: radius.md },
  areaChip: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 3, paddingHorizontal: 8, borderRadius: 999, maxWidth: 220 },
});
