import { Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Ionicons from '@expo/vector-icons/Ionicons';
import { FlatList, KeyboardAvoidingView, Platform, Pressable, View } from 'react-native';
import { NewChatSheet } from '@/components/NewChatSheet';
import { Body, Button, Input, Screen, useTheme } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { convTitle, systemText, useConversations } from '@/lib/conversations';
import { openModerationMenu } from '@/lib/moderation';
import { supabase } from '@/lib/supabase';

type Message = { id: string; sender_id: string | null; kind: string; body: string; meta?: Record<string, unknown> | null; created_at: string };

/** Συνομιλία με ζωντανή ενημέρωση (Supabase Realtime) */
export default function Chat() {
  const { conversationId } = useLocalSearchParams<{ conversationId: string }>();
  const { t, i18n } = useTranslation();
  const { session } = useAuth();
  const c = useTheme();
  const me = session?.user.id;
  const locale = i18n.language === 'en' ? 'en-US' : 'el-GR';
  // Τίτλος στην κορυφή: όνομα φίλου / ομάδας / εξόδου (ίδιος με τη λίστα)
  const convs = useConversations(me);
  const conv = convs.data?.find((x) => x.conversation_id === conversationId);
  const headerTitle = conv ? convTitle(t, locale, conv) : t('messages.title');
  const [editing, setEditing] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState('');

  useEffect(() => {
    if (!conversationId) return;
    supabase
      .from('messages')
      .select('id, sender_id, kind, body, meta, created_at')
      .eq('conversation_id', conversationId)
      .order('created_at', { ascending: false })
      .limit(50)
      .then(({ data }) => setMessages((data as Message[]) ?? []));

    const channel = supabase
      .channel(`conv:${conversationId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `conversation_id=eq.${conversationId}` }, (payload) => {
        const m = payload.new as Message;
        setMessages((prev) => (prev.some((x) => x.id === m.id) ? prev : [m, ...prev]));
      })
      .subscribe();

    supabase
      .from('conversation_members')
      .update({ last_read_at: new Date().toISOString() })
      .eq('conversation_id', conversationId)
      .eq('user_id', me ?? '')
      .then(() => {});

    return () => {
      supabase.removeChannel(channel);
    };
  }, [conversationId, me]);

  async function send() {
    const body = text.trim();
    if (!body || !me) return;
    setText('');
    const { data, error } = await supabase
      .from('messages')
      .insert({ conversation_id: conversationId, sender_id: me, body })
      .select('id, sender_id, kind, body, meta, created_at')
      .single();
    if (!error && data) setMessages((prev) => (prev.some((x) => x.id === data.id) ? prev : [data as Message, ...prev]));
  }

  return (
    <Screen>
      <Stack.Screen
        options={{
          title: headerTitle,
          // ✏️ Ο διαχειριστής της ομάδας αλλάζει όνομα και μέλη
          headerRight: conv?.is_admin
            ? () => (
                <Pressable
                  onPress={() => setEditing(true)}
                  hitSlop={10}
                  accessibilityRole="button"
                  accessibilityLabel={t('messages.editGroup')}
                  style={{ paddingHorizontal: 12 }}
                >
                  <Ionicons name="create-outline" size={24} color={c.primary} />
                </Pressable>
              )
            : undefined,
        }}
      />
      {conv?.is_admin ? (
        <NewChatSheet
          visible={editing}
          mode="group"
          me={me}
          edit={{ conversationId: conv.conversation_id, title: conv.title, members: conv.members }}
          onClose={() => setEditing(false)}
          onCreated={() => convs.refetch()}
        />
      ) : null}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
        <FlatList
          showsVerticalScrollIndicator={false}
          showsHorizontalScrollIndicator={false}
          inverted
          data={messages}
          keyExtractor={(m) => m.id}
          contentContainerStyle={{ padding: 16, gap: 6 }}
          renderItem={({ item }) => {
            const mine = item.sender_id === me;
            if (item.kind === 'system')
              return (
                <Body muted style={{ textAlign: 'center', fontSize: 13 }}>
                  {systemText(t, me, item.body, item.meta)}
                </Body>
              );
            return (
              <Pressable
                disabled={mine || !item.sender_id}
                onLongPress={() => item.sender_id && openModerationMenu({ id: item.sender_id, name: t('moderation.thisUser') }, { messageId: item.id })}
                style={{
                  alignSelf: mine ? 'flex-end' : 'flex-start',
                  backgroundColor: mine ? c.primary : c.card,
                  borderRadius: 16,
                  paddingHorizontal: 12,
                  paddingVertical: 8,
                  maxWidth: '80%',
                }}
              >
                <Body keepEmoji style={{ color: mine ? c.primaryText : c.text }}>
                  {item.body}
                </Body>
              </Pressable>
            );
          }}
        />
        <View style={{ flexDirection: 'row', gap: 8, padding: 12, borderTopWidth: 1, borderTopColor: c.border }}>
          <Input style={{ flex: 1 }} value={text} onChangeText={setText} placeholder={t('messages.placeholder')} onSubmitEditing={send} returnKeyType="send" />
          <View style={{ width: 110 }}>
            <Button title={t('messages.send')} onPress={send} disabled={!text.trim()} />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}
