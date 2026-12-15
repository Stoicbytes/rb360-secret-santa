import React from 'react';
import { View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { Character } from '@/components/Character';
import { Floaty } from '@/components/Effects';
import { Header } from '@/components/Header';
import { Card, Pill, ProgressBar, Screen, T } from '@/components/ui';
import { useStore } from '@/data/store';
import { C, hardShadow } from '@/theme';

export default function Team() {
  const { me, members, readyCount, drawn } = useStore();
  if (!me) return null;
  const left = members.length - readyCount;

  return (
    <Screen>
      <Header title="The team" subtitle={drawn ? 'Draw complete 🎉' : `${left} to go`} />

      <Card tone="gold" delay={0}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <T font="display" size={20}>
            READY
          </T>
          <T font="display" size={40}>
            {readyCount} / {members.length}
          </T>
        </View>
        <ProgressBar value={readyCount} max={members.length} color={C.mint} />
        <T size={14} color="#5a4a10" center>
          {drawn ? 'Everyone is ready and the draw is done!' : left === 0 ? 'Everyone is ready!' : `The draw happens automatically when the last ${left === 1 ? 'person is' : `${left} people are`} ready.`}
        </T>
      </Card>

      <View style={{ gap: 10 }}>
        {members.map((m, i) => (
          <Animated.View
            key={m.id}
            entering={FadeInDown.delay(60 + i * 40).springify().damping(15)}
            style={[
              {
                flexDirection: 'row',
                alignItems: 'center',
                gap: 12,
                backgroundColor: m.ready ? '#d9f7e5' : C.cream,
                borderRadius: 22,
                borderWidth: 3,
                borderColor: C.ink,
                paddingVertical: 8,
                paddingHorizontal: 12,
              },
              hardShadow(4, 'rgba(0,0,0,0.35)'),
            ]}
          >
            {m.ready ? (
              <Floaty amount={3} duration={1200 + (i % 4) * 150}>
                <Character index={m.character} size={50} />
              </Floaty>
            ) : (
              <View style={{ opacity: 0.55 }}>
                <Character index={m.character} size={50} />
              </View>
            )}
            <View style={{ flex: 1 }}>
              <T font="display" size={20} numberOfLines={1}>
                {m.name}
                {m.id === me.id ? ' (you)' : ''}
              </T>
              {m.role === 'admin' ? (
                <T font="bold" size={12} color={C.redDark}>
                  Event admin 👑
                </T>
              ) : null}
            </View>
            <Pill label={m.ready ? 'Ready ✓' : 'Waiting…'} tone={m.ready ? 'green' : 'grey'} />
          </Animated.View>
        ))}
      </View>

      <Card tone="dark" delay={500}>
        <T font="bold" size={14} color={C.cream} center>
          🤫 Wishlists stay secret until the draw. After that, you only ever see the wishlist of the one person you pick gifts for.
        </T>
      </Card>
    </Screen>
  );
}
