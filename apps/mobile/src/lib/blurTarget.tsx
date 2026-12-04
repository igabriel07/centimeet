/**
 * Android: το BlurView θολώνει ένα συγκεκριμένο «στόχο» (BlurTargetView). Τυλίγουμε όλη την εφαρμογή
 * σε έναν στόχο στη ρίζα, ώστε τα μενού/pop-ups να θολώνουν ό,τι υπάρχει από πίσω.
 * iOS & web: δεν χρειάζεται (θολώνει μόνο του).
 */
import { BlurTargetView } from 'expo-blur';
import { createContext, useContext, useRef, type ComponentRef, type ReactNode, type RefObject } from 'react';
import type { View } from 'react-native';

type Target = RefObject<ComponentRef<typeof View> | null>;
const Ctx = createContext<Target | null>(null);

export function BlurRoot({ children }: { children: ReactNode }) {
  const ref = useRef<ComponentRef<typeof View>>(null);
  return (
    <Ctx.Provider value={ref}>
      <BlurTargetView ref={ref} style={{ flex: 1 }}>
        {children}
      </BlurTargetView>
    </Ctx.Provider>
  );
}

export const useBlurTarget = () => useContext(Ctx) ?? undefined;
