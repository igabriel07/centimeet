import { Alert, Platform } from 'react-native';
import i18n from '@/i18n';

/**
 * Διάλογος επιβεβαίωσης «Άκυρο / <ενέργεια>». Στον browser (όπου το Alert με κουμπιά δεν δουλεύει)
 * χρησιμοποιεί το window.confirm.
 */
export function confirmAction(opts: { title: string; body?: string; confirm: string; destructive?: boolean; onConfirm: () => void; onCancel?: () => void }) {
  if (Platform.OS === 'web') {
    if (globalThis.confirm?.([opts.title, opts.body].filter(Boolean).join('\n\n'))) opts.onConfirm();
    else opts.onCancel?.();
    return;
  }
  Alert.alert(opts.title, opts.body, [
    { text: i18n.t('common.cancel'), style: 'cancel', onPress: opts.onCancel },
    { text: opts.confirm, style: opts.destructive ? 'destructive' : 'default', onPress: opts.onConfirm },
  ]);
}
