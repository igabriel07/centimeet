/**
 * ⚙️ Ρυθμίσεις εφαρμογής — μένουν ΜΟΝΟ σε αυτή τη συσκευή (AsyncStorage).
 *  - Εμφάνιση: όπως το κινητό (προεπιλογή) · φωτεινή · σκοτεινή
 *  - Γλώσσα: όπως το κινητό (προεπιλογή) · Ελληνικά · English
 *  - Προεπιλογές νέας εξόδου: πόλη, μέσο μετακίνησης
 *  - Ειδοποιήσεις push on/off
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { CITIES, TRANSPORT_MODES, type CityId, type TransportMode } from '@centimeet/shared';
import { getLocales } from 'expo-localization';
import { Appearance, Platform } from 'react-native';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import i18n from '@/i18n';

export type ThemePref = 'system' | 'light' | 'dark';
export type LanguagePref = 'system' | 'el' | 'en';

export type Settings = {
  theme: ThemePref;
  language: LanguagePref;
  /** Πόλη που προεπιλέγεται στη νέα έξοδο */
  defaultCity: CityId;
  /** Μέσο που προεπιλέγεται για «Εγώ» (κενό = καμία προεπιλογή) */
  defaultMode: TransportMode | null;
  /** Ειδοποιήσεις push (προσκλήσεις, μηνύματα) */
  notifications: boolean;
};

type SettingsStore = Settings & {
  set: <K extends keyof Settings>(key: K, value: Settings[K]) => void;
};

export const DEFAULT_SETTINGS: Settings = {
  theme: 'system',
  language: 'system',
  defaultCity: 'athens',
  defaultMode: null,
  notifications: true,
};

export const useSettings = create<SettingsStore>()(
  persist(
    (set) => ({
      ...DEFAULT_SETTINGS,
      set: (key, value) => set({ [key]: value } as Partial<Settings>),
    }),
    {
      name: 'centimeet-settings',
      version: 1,
      storage: createJSONStorage(() => AsyncStorage),
      partialize: ({ set: _set, ...rest }) => rest,
      // Άγνωστες/παλιές τιμές → προεπιλογή (ποτέ σπασμένη ρύθμιση)
      merge: (stored, current) => {
        const s = (stored ?? {}) as Partial<Settings>;
        return {
          ...current,
          theme: s.theme === 'light' || s.theme === 'dark' ? s.theme : 'system',
          language: s.language === 'el' || s.language === 'en' ? s.language : 'system',
          defaultCity: CITIES.includes(s.defaultCity as CityId) ? (s.defaultCity as CityId) : DEFAULT_SETTINGS.defaultCity,
          defaultMode: TRANSPORT_MODES.includes(s.defaultMode as TransportMode) ? (s.defaultMode as TransportMode) : null,
          notifications: s.notifications !== false,
        };
      },
    },
  ),
);

/** Η γλώσσα του κινητού (μόνο el/en υποστηρίζονται) */
export const deviceLanguage = (): 'el' | 'en' => (getLocales()[0]?.languageCode === 'en' ? 'en' : 'el');

function applyLanguage(pref: LanguagePref) {
  const lng = pref === 'system' ? deviceLanguage() : pref;
  if (i18n.language !== lng) i18n.changeLanguage(lng).catch(() => {});
}

/** Το θέμα επηρεάζει και τα στοιχεία του συστήματος (διάλογοι, πληκτρολόγιο, μπάρα κατάστασης) */
function applyTheme(pref: ThemePref) {
  if (Platform.OS === 'web') return;
  try {
    Appearance.setColorScheme(pref === 'system' ? 'unspecified' : pref);
  } catch {
    // παλιές εκδόσεις: μόνο τα χρώματα της εφαρμογής αλλάζουν (useTheme)
  }
}

// Εφαρμογή μόλις φορτωθούν οι αποθηκευμένες ρυθμίσεις και σε κάθε αλλαγή
useSettings.persist.onFinishHydration((s) => {
  applyLanguage(s.language);
  applyTheme(s.theme);
});
useSettings.subscribe((s, prev) => {
  if (s.language !== prev.language) applyLanguage(s.language);
  if (s.theme !== prev.theme) applyTheme(s.theme);
});
