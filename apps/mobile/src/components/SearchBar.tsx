/** 🔍 Μπάρα αναζήτησης: εικονίδιο · κείμενο · ✕ για καθάρισμα */
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTranslation } from 'react-i18next';
import { useState } from 'react';
import { Platform, Pressable, View, type TextStyle, type ViewStyle } from 'react-native';
import { radius } from '@/theme';
import { Input, useTheme } from './ui';

export function SearchBar({
  value,
  onChangeText,
  placeholder,
  style,
}: {
  value: string;
  onChangeText: (s: string) => void;
  placeholder?: string;
  style?: ViewStyle;
}) {
  const { t } = useTranslation();
  const c = useTheme();
  const [focused, setFocused] = useState(false);
  return (
    <View
      style={[
        {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 6,
          borderWidth: 1,
          borderColor: focused ? c.primary : c.border,
          backgroundColor: c.card,
          borderRadius: radius.pill,
          paddingLeft: 12,
          paddingRight: 6,
        },
        style,
      ]}
    >
      <Ionicons name="search" size={18} color={c.muted} />
      <Input
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder ?? t('invite.search')}
        autoCorrect={false}
        autoCapitalize="none"
        returnKeyType="search"
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        accessibilityLabel={placeholder ?? t('invite.search')}
        style={[
          { flex: 1, borderWidth: 0, paddingHorizontal: 0, paddingVertical: 9, minWidth: 0 },
          Platform.OS === 'web' ? ({ outlineStyle: 'none' } as unknown as TextStyle) : null,
        ]}
      />
      {value ? (
        <Pressable onPress={() => onChangeText('')} hitSlop={8} accessibilityRole="button" accessibilityLabel={t('search.clear')} style={{ padding: 4 }}>
          <Ionicons name="close-circle" size={18} color={c.muted} />
        </Pressable>
      ) : null}
    </View>
  );
}
