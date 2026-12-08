import { categoriesFor, type Activity, type CategorySelection } from '@centimeet/shared';
import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView } from 'react-native';
import { Body, Screen } from '@/components/ui';
import { CategoryPicker } from '@/components/CategoryPicker';
import { HomeInvites } from '@/components/HomeInvites';
import { ParkingSection } from '@/components/Parking';
import { useAuth } from '@/lib/auth';
import { useInviteRefresh } from '@/lib/push';
import { fetchMyOutings, fetchSavedOutings, outingKeys } from '@/lib/outings';
import { useOuting } from '@/store/outing';
import { PullRefresh } from '@/components/PullRefresh';
import { ActivityTiles } from '@/components/ActivityTiles';

/** Αρχική: γρήγορη έναρξη ανά δραστηριότητα + ενεργές προσκλήσεις (με λογαριασμό) */
export default function OutingsHome() {
  const { t } = useTranslation();
  const { reset, setActivity } = useOuting();
  const { session } = useAuth();
  const me = session?.user.id;

  const mine = useQuery({ queryKey: outingKeys.mine, enabled: !!me, queryFn: fetchMyOutings });
  const saved = useQuery({ queryKey: outingKeys.saved, enabled: !!me, queryFn: fetchSavedOutings });
  const refetch = useCallback(() => {
    mine.refetch();
    saved.refetch();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mine.refetch, saved.refetch]);
  // Νέα πρόσκληση ενώ η εφαρμογή είναι ανοιχτή → ανανέωση λίστας
  useInviteRefresh(!!me, refetch);
  useFocusEffect(
    useCallback(() => {
      if (me) refetch();
    }, [me, refetch]),
  );

  const start = (a?: Activity, category?: CategorySelection) => {
    reset();
    if (a) setActivity(a, category);
    // Διάλεξε ήδη δραστηριότητα στην αρχική → στη Νέα συνάντηση το «Πού πάμε;» ξεκινά κλειστό
    router.push(a ? { pathname: '/outing/new', params: { from: 'home' } } : '/outing/new');
  };

  /** Πάτημα σε δραστηριότητα: με κατηγορίες → pop-up επιλογής, αλλιώς (π.χ. «Σημείο») κατευθείαν */
  const [picking, setPicking] = useState<Activity | null>(null);
  // Αυξάνεται σε κάθε pull-to-refresh → τα κουτάκια δραστηριοτήτων γυρνάνε στην αρχή
  const [tilesReset, setTilesReset] = useState(0);
  const resetTiles = useCallback(() => setTilesReset((n) => n + 1), []);
  const onActivity = (a: Activity) => (categoriesFor(a).length ? setPicking(a) : start(a));

  return (
    <Screen>
      <ScrollView
        showsVerticalScrollIndicator={false}
        showsHorizontalScrollIndicator={false}
        refreshControl={<PullRefresh onRefreshExtra={resetTiles} />}
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: 20, paddingTop: 16 }}
      >
        {/* «Πού πάμε;» σε μία μικρή σειρά — περισσότερος χώρος για «Οι έξοδοί μου» */}
        <Body style={{ fontWeight: '700', fontSize: 17 }}>{t('wizard.whatFor')}</Body>
        <ActivityTiles onPress={onActivity} resetKey={tilesReset} />

        {/* Ενεργές προσκλήσεις (με λογαριασμό) */}
        {me && mine.data ? <HomeInvites rows={mine.data} saved={saved.data ?? []} onChanged={() => refetch()} /> : null}
      </ScrollView>

      {/* «Πού πάρκαρα;» — σταθερά κάτω, πάνω από τις καρτέλες */}
      <ParkingSection />

      {picking ? (
        <CategoryPicker
          activity={picking}
          visible
          onClose={() => setPicking(null)}
          onSelect={(category) => {
            const a = picking;
            setPicking(null);
            start(a, category);
          }}
        />
      ) : null}
    </Screen>
  );
}
