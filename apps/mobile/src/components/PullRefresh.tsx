/**
 * «Τράβα προς τα κάτω για ανανέωση»: ξαναφέρνει όλα τα δεδομένα της οθόνης (όσα queries είναι ενεργά).
 * Χρήση: <ScrollView refreshControl={<PullRefresh />} …>
 * Το ScrollView στο Android το «κλωνοποιεί» περνώντας style/children — τα προωθούμε στο RefreshControl.
 */
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useState, type ReactElement } from 'react';
import { RefreshControl, type RefreshControlProps } from 'react-native';
import { useTheme } from './ui';

function PullRefreshImpl(props: Partial<RefreshControlProps> & { onRefreshExtra?: () => Promise<unknown> | void }) {
  const { onRefreshExtra, ...rest } = props;
  const qc = useQueryClient();
  const c = useTheme();
  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await Promise.all([qc.refetchQueries({ type: 'active' }), onRefreshExtra?.()]);
    } catch {
      // τα σφάλματα φαίνονται ήδη στις οθόνες
    } finally {
      setRefreshing(false);
    }
  }, [qc, onRefreshExtra]);
  return <RefreshControl {...rest} refreshing={refreshing} onRefresh={onRefresh} tintColor={c.primary} colors={[c.primary]} progressBackgroundColor={c.card} />;
}

export const PullRefresh = PullRefreshImpl as unknown as (props: { onRefreshExtra?: () => Promise<unknown> | void }) => ReactElement<RefreshControlProps>;
