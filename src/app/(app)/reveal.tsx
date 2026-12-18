import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import Animated, {
  Easing,
  FadeInDown,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { Character } from '@/components/Character';
import { Confetti, Floaty, Wiggle } from '@/components/Effects';
import { Header } from '@/components/Header';
import { Btn, Card, ProgressBar, Screen, T } from '@/components/ui';
import { useStore } from '@/data/store';
import { C } from '@/theme';

const BOX_W = 170;

function GiftBox({ open }: { open: boolean }) {
  const lift = useSharedValue(0);
  useEffect(() => {
    lift.value = open ? withTiming(1, { duration: 650, easing: Easing.out(Easing.back(2)) }) : 0;
  }, [open, lift]);
  const lid = useAnimatedStyle(() => ({
    transform: [{ translateY: -lift.value * 150 }, { rotate: `${lift.value * 28}deg` }, { translateX: lift.value * 40 }],
    opacity: 1 - Math.max(0, lift.value - 0.7) * 3.3,
  }));
  const body = useAnimatedStyle(() => ({ transform: [{ scaleY: 1 - lift.value * 0.06 }], opacity: 1 - Math.max(0, lift.value - 0.6) * 2.5 }));
  const ribbon = { position: 'absolute' as const, backgroundColor: C.gold, borderColor: C.ink };
  return (
    <View style={{ width: BOX_W + 20, height: 190, alignItems: 'center', justifyContent: 'flex-end' }}>
      <Animated.View
        style={[
          { width: BOX_W, height: 120, backgroundColor: C.red, borderWidth: 4, borderColor: C.ink, borderBottomLeftRadius: 18, borderBottomRightRadius: 18, overflow: 'hidden' },
          body,
        ]}
      >
        <View style={[ribbon, { left: BOX_W / 2 - 17, top: 0, bottom: 0, width: 34, borderLeftWidth: 4, borderRightWidth: 4 }]} />
        <View style={{ position: 'absolute', left: 10, top: 14, width: 10, height: 60, borderRadius: 6, backgroundColor: '#fff', opacity: 0.25 }} />
      </Animated.View>
      <Animated.View style={[{ position: 'absolute', top: 22, width: BOX_W + 20, alignItems: 'center' }, lid]}>
        <View style={{ flexDirection: 'row', marginBottom: -6 }}>
          <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: C.gold, borderWidth: 4, borderColor: C.ink, transform: [{ rotate: '-25deg' }, { translateX: 6 }] }} />
          <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: C.gold, borderWidth: 4, borderColor: C.ink, transform: [{ rotate: '25deg' }, { translateX: -6 }] }} />
        </View>
        <View style={{ width: BOX_W + 20, height: 46, backgroundColor: C.redDark, borderWidth: 4, borderColor: C.ink, borderRadius: 12, overflow: 'hidden' }}>
          <View style={[ribbon, { left: (BOX_W + 20) / 2 - 17, top: 0, bottom: 0, width: 34, borderLeftWidth: 4, borderRightWidth: 4 }]} />
        </View>
      </Animated.View>
    </View>
  );
}

function PoppingPerson({ index, photo }: { index: number; photo?: string | null }) {
  const s = useSharedValue(0);
  useEffect(() => {
    s.value = withDelay(350, withSequence(withSpring(1.25, { damping: 6, stiffness: 160 }), withSpring(1, { damping: 8 })));
  }, [s]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: s.value }, { rotate: `${(1 - Math.min(1, s.value)) * -20}deg` }], opacity: Math.min(1, s.value * 2) }));
  return (
    <Animated.View style={style}>
      <Floaty amount={7} tilt={3} duration={1500}>
        <Character index={index} photo={photo} size={170} />
      </Floaty>
    </Animated.View>
  );
}

export default function Reveal() {
  const { me, members, readyCount, drawn, recipient, revealOpen } = useStore();
  const [opened, setOpened] = useState(false);
  const [boom, setBoom] = useState(0);
  if (!me) return null;

  // Waiting room: before the draw.
  if (!drawn || !recipient) {
    return (
      <Screen>
        <Header title="Secret Santa" subtitle="Draw pending ⏳" />
        <Card tone="sky" style={{ alignItems: 'center' }} delay={0}>
          <Floaty amount={10} tilt={6}>
            <View>
              <View style={{ width: 120, height: 120 }}>
                <GiftBox open={false} />
              </View>
            </View>
          </Floaty>
          <T font="display" size={26} center>
            The gift box is sealed 🔐
          </T>
          <T size={16} center color="#2f4a5e">
            When all {members.length} of you are ready, Deva starts the event and everyone gets their person. Nobody (not even Deva!) can peek.
          </T>
          <View style={{ width: '100%', gap: 6 }}>
            <ProgressBar value={readyCount} max={members.length} />
            <T font="bold" size={14} center>
              {readyCount} of {members.length} ready
            </T>
          </View>
          {!me.ready ? <Btn label="Finish my wishlist" onPress={() => router.replace('/wishlist')} /> : null}
        </Card>
      </Screen>
    );
  }

  const open = () => {
    if (opened) return;
    setOpened(true);
    setBoom((b) => b + 1);
  };

  return (
    <Screen>
      <Confetti fireKey={boom} count={64} />
      <Header title="Your reveal" subtitle="Top secret 🤫" />
      <Card tone={opened ? 'gold' : 'cream'} style={{ alignItems: 'center', paddingVertical: 24 }} delay={0}>
        {!opened ? (
          <>
            <T font="display" size={26} center>
              Your Secret Santa person is…
            </T>
            <Pressable onPress={open} accessibilityRole="button" accessibilityLabel="Open the gift box" style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.94 : 1 }] })}>
              <Wiggle>
                <GiftBox open={false} />
              </Wiggle>
            </Pressable>
            <Btn label="Tap to open! 🎁" variant="gold" onPress={open} />
            <T size={13} color={C.greyText} center>
              Don't let anyone see your screen!
            </T>
          </>
        ) : (
          <>
            <View style={{ height: 40 }}>
              <GiftBox open />
            </View>
            <PoppingPerson index={recipient.character} photo={recipient.photoUrl} />
            <Animated.View entering={FadeInDown.delay(900).springify()} style={{ alignItems: 'center', gap: 6 }}>
              <T font="bold" size={16} color="#5a4a10">
                You are Secret Santa for
              </T>
              <T font="display" size={46} color={C.redDark} center style={{ textShadowColor: C.ink, textShadowOffset: { width: 0, height: 3 }, textShadowRadius: 0 }}>
                🎁 {recipient.name.toUpperCase()}
              </T>
            </Animated.View>
          </>
        )}
      </Card>

      <Card tone={revealOpen ? 'red' : 'sky'} delay={100}>
        <T font="display" size={22}>
          🎄 The big reveal
        </T>
        <T size={14} color="#3d5446">
          {revealOpen
            ? "It's open! See every Santa at once and share your gifts."
            : 'On Christmas Eve, everyone\'s Santa is revealed at once. Until then, stay sneaky!'}
        </T>
        <Btn label={revealOpen ? 'Reveal all Santas! 🎉' : 'See the countdown ⏳'} variant={revealOpen ? 'red' : 'white'} small={!revealOpen} onPress={() => router.push('/christmas')} />
      </Card>

      {opened ? (
        <Animated.View entering={FadeInDown.delay(1300).springify()} style={{ gap: 12 }}>
          <Btn label={`See ${recipient.name}'s wishlist 🛍️`} onPress={() => router.push('/recipient')} />
          <Btn label="Secret missions 🎯" variant="gold" onPress={() => router.replace('/missions')} />
          <Btn label="Close the box again" variant="white" small onPress={() => setOpened(false)} />
          <Card tone="dark">
            <T font="bold" size={14} color={C.cream} center>
              🤐 Keep it secret, keep it fun! Only you can see who you got.
            </T>
          </Card>
        </Animated.View>
      ) : null}
    </Screen>
  );
}
