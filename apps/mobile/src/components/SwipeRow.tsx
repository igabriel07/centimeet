/**
 * Γραμμή λίστας που σέρνεται προς τα αριστερά και αποκαλύπτει δεξιά ένα κόκκινο 🗑 (όπως στο Messenger/Mail).
 * Χωρίς επιπλέον βιβλιοθήκη: PanResponder + Animated. Μόνο ένα ανοιχτό κάθε φορά (openKey/onOpen).
 */
import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useRef, type ReactNode } from 'react';
import { Animated, PanResponder, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useTheme } from './ui';

const ACTION_WIDTH = 76;
const native = Platform.OS !== 'web';

export function SwipeRow({
  children,
  open,
  onOpenChange,
  onDelete,
  deleteLabel,
  disabled,
}: {
  children: ReactNode;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDelete: () => void;
  deleteLabel: string;
  /** π.χ. σε λειτουργία επιλογής */
  disabled?: boolean;
}) {
  const c = useTheme();
  const x = useRef(new Animated.Value(0)).current;
  const base = useRef(0);
  const onOpenChangeRef = useRef(onOpenChange);
  onOpenChangeRef.current = onOpenChange;

  const settle = (to: number) => {
    base.current = to;
    Animated.spring(x, { toValue: to, useNativeDriver: native, bounciness: 0, speed: 20 }).start();
  };

  useEffect(() => {
    settle(open && !disabled ? -ACTION_WIDTH : 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, disabled]);

  const pan = useRef(
    PanResponder.create({
      // Μόνο οριζόντιο σύρσιμο — το κάθετο μένει στο scroll της λίστας.
      // Capture: η κίνηση «κλέβεται» από το Pressable της γραμμής (αλλιώς το πάτημα κρατά τον έλεγχο)
      onMoveShouldSetPanResponderCapture: (_, g) => Math.abs(g.dx) > 10 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_, g) => {
        x.setValue(Math.max(-ACTION_WIDTH * 1.4, Math.min(0, base.current + g.dx)));
      },
      onPanResponderRelease: (_, g) => {
        const next = base.current + g.dx < -ACTION_WIDTH / 2 || g.vx < -0.5;
        settle(next ? -ACTION_WIDTH : 0);
        onOpenChangeRef.current(next);
      },
      onPanResponderTerminate: () => settle(base.current),
    }),
  ).current;

  return (
    <View style={{ overflow: 'hidden' }}>
      <View style={[st.action, { backgroundColor: c.danger }]}>
        <Pressable onPress={onDelete} accessibilityRole="button" accessibilityLabel={deleteLabel} style={st.actionBtn}>
          <Ionicons name="trash" size={24} color="#fff" />
        </Pressable>
      </View>
      <Animated.View style={{ transform: [{ translateX: x }], backgroundColor: c.bg }} {...(disabled ? {} : pan.panHandlers)}>
        {children}
      </Animated.View>
    </View>
  );
}

const st = StyleSheet.create({
  action: { position: 'absolute', top: 0, bottom: 0, right: 0, width: ACTION_WIDTH, alignItems: 'center', justifyContent: 'center' },
  actionBtn: { flex: 1, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' },
});
