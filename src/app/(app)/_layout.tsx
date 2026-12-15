import { Redirect, Slot, router, usePathname } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { FadeInUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Btn, Sheet, T } from '@/components/ui';
import { useStore } from '@/data/store';
import { C, hardShadow } from '@/theme';

const TABS = [
  { path: '/home', label: 'Home', emoji: '🏠' },
  { path: '/wishlist', label: 'Wishlist', emoji: '🎁' },
  { path: '/team', label: 'Team', emoji: '👯' },
  { path: '/reveal', label: 'Reveal', emoji: '🎅' },
] as const;

function PreviewTools() {
  const { previewFillOthers, previewReset, signOut, drawn } = useStore();
  const [open, setOpen] = useState(false);
  const insets = useSafeAreaInsets();
  return (
    <>
      <Pressable
        accessibilityLabel="Preview tools"
        onPress={() => setOpen(true)}
        style={[
          { position: 'absolute', right: 12, bottom: 96 + insets.bottom, width: 46, height: 46, borderRadius: 23, backgroundColor: C.gold, borderWidth: 3, borderColor: C.ink, alignItems: 'center', justifyContent: 'center', zIndex: 20 },
          hardShadow(3),
        ]}
      >
        <T size={22}>🧪</T>
      </Pressable>
      <Sheet visible={open} onClose={() => setOpen(false)}>
        <T font="display" size={26} center>
          🧪 Preview tools
        </T>
        <T size={15} center color="#3d5446">
          Shortcuts for testing the screens. These disappear when the real backend is connected.
        </T>
        <Btn
          label="Fill + ready everyone else"
          variant="green"
          onPress={() => {
            previewFillOthers(true);
            setOpen(false);
          }}
        />
        <Btn
          label="Give everyone else 3 gifts"
          variant="white"
          onPress={() => {
            previewFillOthers(false);
            setOpen(false);
          }}
        />
        <Btn
          label="Reset all sample data"
          variant="gold"
          onPress={() => {
            previewReset();
            setOpen(false);
            router.replace('/');
          }}
        />
        <Btn
          label="Switch person"
          variant="white"
          onPress={() => {
            signOut();
            setOpen(false);
            router.replace('/');
          }}
        />
        <T size={12} center color={C.greyText}>
          {drawn ? 'The draw has happened.' : 'Tip: ready up yourself last to watch the draw fire!'}
        </T>
        <Btn label="Close" variant="dark" small onPress={() => setOpen(false)} />
      </Sheet>
    </>
  );
}

export default function AppLayout() {
  const { me } = useStore();
  const path = usePathname();
  const insets = useSafeAreaInsets();
  if (!me) return <Redirect href="/" />;

  const tabs = me.role === 'admin' ? [...TABS, { path: '/admin', label: 'Admin', emoji: '🛠️' }] : TABS;
  return (
    <View style={{ flex: 1, backgroundColor: C.forest }}>
      <Slot />
      <PreviewTools />
      <Animated.View
        entering={FadeInUp.delay(200).springify()}
        style={{ position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center', paddingBottom: Math.max(insets.bottom, 10), paddingHorizontal: 10 }}
        pointerEvents="box-none"
      >
        <View
          style={[
            { flexDirection: 'row', width: '100%', maxWidth: 560, backgroundColor: C.cream, borderRadius: 30, borderWidth: 3, borderColor: C.ink, padding: 6, gap: 4 },
            hardShadow(5, 'rgba(0,0,0,0.45)'),
          ]}
        >
          {tabs.map((t) => {
            const active = path === t.path;
            return (
              <Pressable
                key={t.path}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                onPress={() => router.replace(t.path)}
                style={({ pressed }) => ({
                  flex: 1,
                  alignItems: 'center',
                  paddingVertical: 7,
                  borderRadius: 22,
                  backgroundColor: active ? C.gold : 'transparent',
                  borderWidth: active ? 2.5 : 0,
                  borderColor: C.ink,
                  transform: [{ translateY: active ? -3 : 0 }, { scale: pressed ? 0.93 : 1 }],
                })}
              >
                <T size={active ? 25 : 22}>{t.emoji}</T>
                <T font="bold" size={11} color={active ? C.ink : C.greyText}>
                  {t.label}
                </T>
              </Pressable>
            );
          })}
        </View>
      </Animated.View>
    </View>
  );
}
