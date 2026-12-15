import { Redirect, Slot, router, usePathname } from 'expo-router';
import React from 'react';
import { Pressable, View } from 'react-native';
import Animated, { FadeInUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Btn, Card, Screen, T, Toast } from '@/components/ui';
import { useStore } from '@/data/store';
import { C, hardShadow } from '@/theme';

const TABS = [
  { path: '/home', label: 'Home', emoji: '🏠' },
  { path: '/wishlist', label: 'Wishlist', emoji: '🎁' },
  { path: '/team', label: 'Team', emoji: '👯' },
  { path: '/missions', label: 'Missions', emoji: '🎯' },
  { path: '/reveal', label: 'Reveal', emoji: '🎅' },
] as const;

export default function AppLayout() {
  const { status, me, notice, dismissNotice, signOut, refresh } = useStore();
  const path = usePathname();
  const insets = useSafeAreaInsets();

  React.useEffect(() => {
    if (!notice) return;
    const t = setTimeout(dismissNotice, 4000);
    return () => clearTimeout(t);
  }, [notice, dismissNotice]);

  if (status === 'loading') return <View style={{ flex: 1, backgroundColor: C.forest }} />;
  if (status === 'out') return <Redirect href="/" />;
  if (status === 'noprofile' || !me) {
    return (
      <Screen nav={false}>
        <Card tone="red" style={{ marginTop: 60 }}>
          <T font="display" size={26} center>
            Your login isn't linked yet 🔗
          </T>
          <T size={16} center>
            You're signed in, but not connected to a team member. Ask Deva for a fresh invite link.
          </T>
          <Btn label="Try again" variant="white" onPress={refresh} />
          <Btn
            label="Log out"
            variant="dark"
            small
            onPress={async () => {
              await signOut();
              router.replace('/');
            }}
          />
        </Card>
      </Screen>
    );
  }

  const tabs = me.role === 'admin' ? [...TABS, { path: '/admin', label: 'Admin', emoji: '🛠️' }] : TABS;
  return (
    <View style={{ flex: 1, backgroundColor: C.forest }}>
      <Slot />
      <Toast message={notice} />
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
