/**
 * «Διαλέγω εγώ το μέρος»: ο διοργανωτής ορίζει το μαγαζί/σημείο από πριν.
 *  - Μαγαζιά της κατηγορίας στο κέντρο της πόλης: ☰ λίστα (με αναζήτηση όταν είναι πολλά) ή 🗺️ χάρτης
 *    (π.χ. καφέ = πολλά → αναζήτηση + χάρτης · σινεμά = λίγα → αρκεί η λίστα)
 *  - Ή οποιαδήποτε διεύθυνση / πινέζα στον χάρτη / η τοποθεσία μου (PlaceSearch)
 */
import {
  CITY_CONFIG,
  haversineKm,
  NEARBY_RADIUS_M,
  type Activity,
  type CategorySelection,
  type CityId,
  type FixedVenue,
  type LatLng,
  type PlaceSuggestion,
  type PlaceSuggestionKind,
  type Venue,
} from '@centimeet/shared';
import Ionicons from '@expo/vector-icons/Ionicons';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View, type TextStyle } from 'react-native';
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

/** Πόσες γραμμές φαίνονται σε κάθε λίστα (προτάσεις / αποτελέσματα) — οι υπόλοιπες με scroll μέσα στο πλαίσιο */
const VISIBLE_ROWS = 5;
const ROW_H = 58;
/** Ακτίνα αναζήτησης των «δημοφιλών» (κέντρο πόλης) — ίδια με του server */
const POPULAR_RADIUS_M = 4000;

const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

type Region = { latitude: number; longitude: number; latitudeDelta: number; longitudeDelta: number };
type Item = { key: string; kind: PlaceSuggestionKind; venue?: Venue; sug?: PlaceSuggestion };
const KIND_ICON: Record<PlaceSuggestionKind, ComponentProps<typeof Ionicons>['name']> = {
  place: 'storefront-outline',
  address: 'location-outline',
  area: 'map-outline',
};

/** Περιοχή χάρτη που χωράει όλα τα σημεία (ή γύρω από ένα κέντρο) */
function regionFor(pts: LatLng[], fallback: LatLng): Region {
  if (!pts.length) return { latitude: fallback.lat, longitude: fallback.lng, latitudeDelta: 0.02, longitudeDelta: 0.02 };
  const lats = pts.map((p) => p.lat);
  const lngs = pts.map((p) => p.lng);
  const [minLat, maxLat, minLng, maxLng] = [Math.min(...lats), Math.max(...lats), Math.min(...lngs), Math.max(...lngs)];
  return {
    latitude: (minLat + maxLat) / 2,
    longitude: (minLng + maxLng) / 2,
    latitudeDelta: Math.max(0.01, (maxLat - minLat) * 1.3),
    longitudeDelta: Math.max(0.01, (maxLng - minLng) * 1.3),
  };
}
const inRegion = (p: LatLng, r: Region) => Math.abs(p.lat - r.latitude) <= r.latitudeDelta / 2 && Math.abs(p.lng - r.longitude) <= r.longitudeDelta / 2;

/**
 * Ενιαία αναζήτηση: μαγαζιά (της κατηγορίας) + διευθύνσεις + περιοχές, με μικρή ένδειξη δεξιά (μέρος/διεύθυνση/περιοχή).
 *  - «Προτάσεις» = μαγαζιά στο κέντρο (ή στην περιοχή που διάλεξες) — σταθερή λίστα, 5 ορατά + scroll
 *  - Πληκτρολόγηση: «Αποτελέσματα» κάτω από την αναζήτηση (ή κάτω από τον χάρτη) και οι προτάσεις μαζεύονται
 *  - 🗺️ Χάρτης: οι προτάσεις ακολουθούν ό,τι φαίνεται στον χάρτη· σε σημείο χωρίς φορτωμένα μαγαζιά → «Αναζήτηση σε αυτή την περιοχή»
 *  - Περιοχή → τα μαγαζιά της περιοχής · μαγαζί/διεύθυνση → επιλογή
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
  /** Πινέζα που πατήθηκε στον χάρτη */
  const [focused, setFocused] = useState<Venue | null>(null);
  /** Περιοχή που διάλεξε (αναζήτηση ή «αναζήτηση σε αυτή την περιοχή») → μαγαζιά γύρω της */
  const [area, setArea] = useState<{ label: string; center: LatLng } | null>(null);
  const [busy, setBusy] = useState(false);
  /** Τι φαίνεται τώρα στον χάρτη */
  const [mapRegion, setMapRegion] = useState<Region | null>(null);
  /** Ο χάρτης να «πάει» στα μαγαζιά της νέας περιοχής μόλις φορτωθούν (μόνο όταν διαλέχτηκε από την αναζήτηση) */
  const [fitPending, setFitPending] = useState(false);
  /** Οι προτάσεις ανοιγμένες ενώ γράφεις (κανονικά μαζεύονται) */
  const [sugOpen, setSugOpen] = useState(false);
  const mapRef = useRef<MapView | null>(null);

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
    // Στον χάρτη μένουν οι παλιές πινέζες ώσπου να έρθουν οι νέες
    placeholderData: keepPreviousData,
    queryFn: () => api.nearbyVenues({ city, activity: venueActivity!, category, lat: area!.center.lat, lng: area!.center.lng }),
  });
  const source = area ? nearby : popular;
  const venues = useMemo(() => (venueActivity ? (source.data?.venues ?? []) : []), [venueActivity, source.data]);
  /** Από πού φορτώθηκαν τα μαγαζιά και πόσο μακριά */
  const origin = area?.center ?? CITY_CONFIG[city].center;
  const originRadiusM = area ? NEARBY_RADIUS_M : POPULAR_RADIUS_M;
  const fit = useMemo(
    () =>
      regionFor(
        venues.map((v) => v.location),
        origin,
      ),
    [venues, origin],
  );

  useEffect(() => {
    if (!fitPending || view !== 'map' || source.isPlaceholderData || !source.data) return;
    mapRef.current?.animateToRegion(fit, 400);
    setFitPending(false);
  }, [fitPending, view, source.isPlaceholderData, source.data, fit]);

  const q = norm(query.trim());
  // Αποτελέσματα αναζήτησης: μαγαζιά της λίστας που ταιριάζουν + ό,τι βρήκε ο server (μαγαζιά, περιοχές, διευθύνσεις)
  const results: Item[] = useMemo(() => {
    if (!q) return [];
    const vs = venues.filter((v) => norm(`${v.name} ${v.address ?? ''}`).includes(q));
    const names = new Set(vs.map((v) => norm(v.name)));
    return [
      ...vs.map((v): Item => ({ key: `v:${v.id}`, kind: 'place', venue: v })),
      ...addr.results.filter((s) => !names.has(norm(s.mainText))).map((s): Item => ({ key: `s:${s.placeId}`, kind: s.kind ?? 'address', sug: s })),
    ];
  }, [venues, addr.results, q]);

  // Προτάσεις: στον χάρτη όσα φαίνονται (τα πιο κοντινά στο κέντρο πρώτα)· αλλιώς όλα με τη σειρά του server
  const inView = useMemo(() => {
    if (view !== 'map' || !mapRegion) return venues;
    const center = { lat: mapRegion.latitude, lng: mapRegion.longitude };
    return venues
      .filter((v) => inRegion(v.location, mapRegion))
      .map((v) => ({ v, d: haversineKm(center, v.location) }))
      .sort((a, b) => a.d - b.d)
      .map((x) => x.v);
  }, [venues, view, mapRegion]);
  const suggestions: Item[] = inView.map((v) => ({ key: `v:${v.id}`, kind: 'place', venue: v }));

  if (value) return <ChosenVenue venue={value} onChange={() => onChange(undefined)} />;

  const typing = (text: string) => {
    addr.setQuery(text);
    setSugOpen(false);
  };
  /** Επιλογή μαγαζιού — αποθηκεύεται με πλήρη διεύθυνση (οδός, περιοχή, πόλη, ΤΚ) */
  const pickVenue = async (v: Venue) => {
    setFocused(null);
    setBusy(true);
    const address = await fullAddressOf(v);
    setBusy(false);
    onChange({ ...venueFromPlace(v), address });
  };
  const tapItem = async (it: Item) => {
    if (it.venue) return pickVenue(it.venue);
    const s = it.sug!;
    setBusy(true);
    const pl = await addr.pick(s);
    setBusy(false);
    if (!pl) return;
    // Περιοχή → τα μαγαζιά της (και ο χάρτης πάει εκεί)
    if (it.kind === 'area' && venueActivity) {
      setArea({ label: s.mainText, center: pl.location });
      setFocused(null);
      setFitPending(true);
      return;
    }
    // Μέρος / διεύθυνση → αυτό είναι το σημείο συνάντησης (χωρίς να επαναλαμβάνεται το όνομα στη διεύθυνση)
    onChange({ id: pl.placeId, name: pl.name, address: s.secondaryText || pl.address, location: pl.location });
  };
  const toggleMap = () => {
    setFocused(null);
    setMapRegion(null);
    // Αν τα μαγαζιά δεν έχουν φορτωθεί ακόμα, ο χάρτης πάει σε αυτά μόλις έρθουν
    if (view === 'list' && !source.data) setFitPending(true);
    setView((v) => (v === 'map' ? 'list' : 'map'));
  };
  /** «Αναζήτηση σε αυτή την περιοχή»: ο χάρτης είναι μακριά από εκεί που φορτώθηκαν τα μαγαζιά, ή δεν φαίνεται κανένα */
  const mapCenter = mapRegion ? { lat: mapRegion.latitude, lng: mapRegion.longitude } : null;
  const showSearchHere =
    view === 'map' && !!mapCenter && !!venueActivity && !source.isFetching && (!inView.length || haversineKm(mapCenter, origin) * 1000 > originRadiusM * 0.8);
  const searchHere = () => {
    if (!mapCenter) return;
    setFocused(null);
    setArea({ label: t('fixed.mapArea'), center: { lat: Number(mapCenter.lat.toFixed(4)), lng: Number(mapCenter.lng.toFixed(4)) } });
  };

  const noMatch = !!q && !addr.loading && !results.length;
  const loading = busy || (!!q && addr.loading) || source.isFetching;
  const sugVisible = !q || sugOpen;

  const row = (it: Item, i: number) => {
    const name = it.venue?.name ?? it.sug!.mainText;
    const sub = it.sug?.secondaryText;
    return (
      <Pressable
        key={it.key}
        onPress={() => tapItem(it)}
        accessibilityRole="button"
        accessibilityLabel={`${name} · ${t(`fixed.kind_${it.kind}`)}`}
        style={({ pressed }) => [st.row, { borderTopWidth: i ? 1 : 0, borderTopColor: c.border, opacity: pressed ? 0.6 : 1 }]}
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
  };
  const listBox = (items: Item[], id: string) => <ListBox key={id} items={items} row={row} />;
  const heading = (label: string, extra?: ReactNode) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
      <Text style={st.heading(c.muted)}>{label}</Text>
      {extra}
    </View>
  );

  const resultsBlock = q ? (
    <View style={{ gap: 6 }}>
      {heading(
        results.length ? `${t('fixed.results')} (${results.length})` : t('fixed.results'),
        addr.loading || busy ? <ActivityIndicator size="small" /> : null,
      )}
      {noMatch ? <Body muted>{t('fixed.nothingFound', { q: query.trim() })}</Body> : results.length ? listBox(results, `r:${q}`) : null}
    </View>
  ) : null;

  const mapBlock =
    view === 'map' ? (
      <View style={[st.mapBox, { borderColor: c.border }]}>
        <MapView
          ref={mapRef}
          style={{ flex: 1 }}
          initialRegion={fit}
          onRegionChangeComplete={(r: Region) => setMapRegion(r)}
          // Android: το πάτημα σε πινέζα φτάνει ΚΑΙ στον χάρτη (action 'marker-press') — να μην ακυρώνει την επιλογή
          onPress={(e: { nativeEvent?: { action?: string } }) => {
            if (e?.nativeEvent?.action === 'marker-press') return;
            setFocused(null);
          }}
        >
          {venues.map((v) => (
            <Marker
              key={v.id}
              coordinate={{ latitude: v.location.lat, longitude: v.location.lng }}
              title={v.name}
              pinColor={focused?.id === v.id ? c.primary : c.venue}
              onPress={() => setFocused(v)}
            />
          ))}
        </MapView>
        {showSearchHere ? (
          <Pressable
            onPress={searchHere}
            accessibilityRole="button"
            style={({ pressed }) => [st.searchHere, { backgroundColor: c.card, borderColor: c.border, opacity: pressed ? 0.8 : 1 }]}
          >
            <Ionicons name="search" size={15} color={c.primary} />
            <Text style={{ color: c.text, fontWeight: '700', fontSize: 13 }}>{t('fixed.searchHere')}</Text>
          </Pressable>
        ) : null}
        {source.isFetching ? <ActivityIndicator style={st.mapSpinner} /> : null}
        {focused ? (
          <View style={[st.mapCard, { backgroundColor: c.card, borderColor: c.border }]}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: c.text, fontWeight: '700' }} numberOfLines={1}>
                {focused.name}
              </Text>
              <VenueAddress venue={focused} hideIf={focused.name} style={{ color: c.muted, fontSize: typeScale.small }} numberOfLines={1} />
            </View>
            <Pressable onPress={() => pickVenue(focused)} accessibilityRole="button" style={[st.pickBtn, { backgroundColor: c.primary }]}>
              <Text style={{ color: c.primaryText, fontWeight: '700' }}>{t('fixed.pick')}</Text>
            </Pressable>
          </View>
        ) : venues.length ? (
          <View style={[st.mapHint, { backgroundColor: c.card }]}>
            <Text style={{ color: c.muted, fontSize: 12 }}>{t('fixed.tapPin')}</Text>
          </View>
        ) : null}
      </View>
    ) : null;

  return (
    <View style={{ gap: 10 }}>
      {/* Αναζήτηση + 🗺️ */}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Input clearable value={query} onChangeText={typing} placeholder={t(venueActivity ? 'fixed.searchAll' : 'fixed.searchSpot')} autoCorrect={false} />
        </View>
        {venueActivity ? (
          <Pressable
            onPress={toggleMap}
            accessibilityRole="button"
            accessibilityLabel={t('fixed.view_map')}
            style={({ pressed }) => [
              st.mapBtn,
              { backgroundColor: view === 'map' ? c.primary : c.chip, borderColor: view === 'map' ? c.primary : c.border, opacity: pressed ? 0.8 : 1 },
            ]}
          >
            <Ionicons name="map-outline" size={22} color={view === 'map' ? c.primaryText : c.text} />
          </Pressable>
        ) : null}
      </View>

      {/* Χωρίς χάρτη: αποτελέσματα αμέσως κάτω από την αναζήτηση · με χάρτη: κάτω από τον χάρτη */}
      {view === 'map' ? mapBlock : resultsBlock}
      {view === 'map' ? resultsBlock : null}

      {/* «Προτάσεις» (+ η περιοχή με ✕) — μαζεμένες όσο γράφεις, πάτημα για άνοιγμα */}
      {venueActivity ? (
        <View style={{ gap: 6 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <Pressable
              disabled={!q}
              onPress={() => setSugOpen((o) => !o)}
              accessibilityRole={q ? 'button' : undefined}
              hitSlop={8}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}
            >
              <Text style={st.heading(c.muted)}>{suggestions.length ? `${t('fixed.suggestions')} (${suggestions.length})` : t('fixed.suggestions')}</Text>
              {q ? <Ionicons name={sugVisible ? 'chevron-up' : 'chevron-down'} size={16} color={c.muted} /> : null}
            </Pressable>
            {area ? (
              <Pressable
                onPress={() => {
                  setArea(null);
                  setFocused(null);
                  setFitPending(true);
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
            {!q && loading ? <ActivityIndicator size="small" /> : null}
          </View>
          {sugVisible ? (
            <>
              {source.isError ? <Body muted>{t('fixed.popularError')}</Body> : null}
              {source.data && !venues.length ? <Body muted>{t(area ? 'fixed.areaEmpty' : 'fixed.popularEmpty')}</Body> : null}
              {venues.length && !suggestions.length ? <Body muted>{t('fixed.noneInView')}</Body> : null}
              {suggestions.length ? listBox(suggestions, `s:${area?.center.lat ?? ''}:${area?.center.lng ?? ''}`) : null}
            </>
          ) : null}
        </View>
      ) : null}
      {venues.some((v) => v.fromOsm || v.source === 'osm') ? <OsmAttribution /> : null}
    </View>
  );
}

/**
 * Πλαίσιο λίστας: ως 5 γραμμές ορατές, οι υπόλοιπες με scroll μέσα του.
 * Οι γραμμές δημιουργούνται σταδιακά καθώς κάνεις scroll (κάθε μία ζητάει πλήρη διεύθυνση από τον server).
 */
function ListBox({ items, row }: { items: Item[]; row: (it: Item, i: number) => ReactNode }) {
  const c = useTheme();
  const [n, setN] = useState(VISIBLE_ROWS * 2);
  return (
    <View style={[st.listBox, { borderColor: c.border, backgroundColor: c.card }]}>
      <ScrollView
        style={{ maxHeight: ROW_H * VISIBLE_ROWS + 4 }}
        nestedScrollEnabled
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={100}
        onScroll={(e) => {
          const { contentOffset, layoutMeasurement, contentSize } = e.nativeEvent;
          if (n < items.length && contentOffset.y + layoutMeasurement.height > contentSize.height - ROW_H * 3) setN((x) => x + VISIBLE_ROWS * 2);
        }}
      >
        {items.slice(0, n).map(row)}
      </ScrollView>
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

const st = {
  ...StyleSheet.create({
    row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: ROW_H, paddingVertical: 8, paddingHorizontal: 12 },
    listBox: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.md, overflow: 'hidden' },
    searchHere: {
      position: 'absolute',
      top: 10,
      alignSelf: 'center',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingVertical: 8,
      paddingHorizontal: 14,
      borderRadius: 999,
      borderWidth: StyleSheet.hairlineWidth,
      elevation: 3,
      shadowColor: '#000',
      shadowOpacity: 0.15,
      shadowRadius: 6,
      shadowOffset: { width: 0, height: 2 },
    },
    mapSpinner: { position: 'absolute', top: 12, right: 12 },
  }),
  heading: (color: string): TextStyle => ({ color, fontWeight: '700', fontSize: 12, letterSpacing: 0.6, textTransform: 'uppercase' }),
  ...StyleSheet.create({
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
  }),
};
