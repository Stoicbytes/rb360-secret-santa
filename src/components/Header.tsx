import { router } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useStore } from '@/data/store';
import { C, hardShadow } from '@/theme';
import { Character } from './Character';
import { Confirm, T } from './ui';

export function Header({ title, subtitle }: { title: string; subtitle?: string }) {
  const { me, signOut } = useStore();
  const [ask, setAsk] = useState(false);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingTop: 6 }}>
      {me ? <Character index={me.character} photo={me.photoUrl} size={52} /> : null}
      <View style={{ flex: 1 }}>
        <T font="display" size={28} color={C.cream} numberOfLines={1}>
          {title}
        </T>
        {subtitle ? (
          <T font="bold" size={14} color={C.mint} numberOfLines={1}>
            {subtitle}
          </T>
        ) : null}
      </View>
      <Pressable
        accessibilityLabel="Log out"
        onPress={() => setAsk(true)}
        style={({ pressed }) => [
          { backgroundColor: C.cream, borderWidth: 3, borderColor: C.ink, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 8, transform: [{ translateY: pressed ? 3 : 0 }] },
          hardShadow(pressed ? 1 : 4),
        ]}
      >
        <T font="bold" size={14}>
          Log out
        </T>
      </Pressable>
      <Confirm
        visible={ask}
        title="Leaving so soon? 👋"
        body="You'll need to log in again to come back."
        yes="Log me out"
        onYes={() => {
          setAsk(false);
          signOut();
          router.replace('/');
        }}
        onClose={() => setAsk(false)}
      />
    </View>
  );
}
