import React, { useEffect, useMemo } from 'react';
import { View, useWindowDimensions } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

/** Deterministic pseudo-random so flakes don't jump on re-render. */
const rnd = (n: number) => {
  const x = Math.sin(n * 9301 + 49297) * 233280;
  return x - Math.floor(x);
};

function Flake({ i, height, width }: { i: number; height: number; width: number }) {
  const y = useSharedValue(0);
  const size = 5 + rnd(i) * 9;
  const left = rnd(i + 50) * width;
  const dur = 7000 + rnd(i + 90) * 9000;
  const sway = 10 + rnd(i + 20) * 24;
  useEffect(() => {
    y.value = withDelay(
      rnd(i + 7) * 6000,
      withRepeat(withTiming(1, { duration: dur, easing: Easing.linear }), -1, false),
    );
    return () => cancelAnimation(y);
  }, [y, dur, i]);
  const style = useAnimatedStyle(() => ({
    transform: [
      { translateY: -20 + y.value * (height + 40) },
      { translateX: Math.sin(y.value * 12 + i) * sway },
    ],
    opacity: y.value === 0 ? 0 : 0.85,
  }));
  return (
    <Animated.View
      style={[
        { position: 'absolute', top: 0, left, width: size, height: size, borderRadius: size, backgroundColor: '#fff' },
        style,
      ]}
    />
  );
}

export function Snow({ count = 26 }: { count?: number }) {
  const { width, height } = useWindowDimensions();
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, overflow: 'hidden' }}>
      {Array.from({ length: count }, (_, i) => (
        <Flake key={i} i={i} height={height} width={width} />
      ))}
    </View>
  );
}

const COLORS = ['#ffc83d', '#e8404a', '#7ee0a6', '#8fd3ff', '#ff9ec4', '#ffffff', '#c58bff'];

function Piece({ i, fireKey }: { i: number; fireKey: number }) {
  const p = useSharedValue(0);
  const spec = useMemo(
    () => ({
      angle: -Math.PI / 2 + (rnd(i + fireKey * 3) - 0.5) * Math.PI * 1.5,
      dist: 140 + rnd(i + 11) * 220,
      rot: (rnd(i + 5) - 0.5) * 1440,
      size: 8 + rnd(i + 33) * 8,
      color: COLORS[i % COLORS.length],
      round: i % 3 === 0,
      dur: 1500 + rnd(i + 70) * 900,
    }),
    [i, fireKey],
  );
  useEffect(() => {
    if (!fireKey) return;
    p.value = 0;
    p.value = withTiming(1, { duration: spec.dur, easing: Easing.out(Easing.cubic) });
  }, [fireKey, p, spec.dur]);
  const style = useAnimatedStyle(() => ({
    opacity: p.value === 0 ? 0 : 1 - p.value * p.value * p.value,
    transform: [
      { translateX: Math.cos(spec.angle) * spec.dist * p.value },
      { translateY: Math.sin(spec.angle) * spec.dist * p.value + 320 * p.value * p.value },
      { rotate: `${spec.rot * p.value}deg` },
    ],
  }));
  return (
    <Animated.View
      style={[
        {
          position: 'absolute',
          width: spec.size,
          height: spec.size * (spec.round ? 1 : 0.55),
          borderRadius: spec.round ? spec.size : 2,
          backgroundColor: spec.color,
        },
        style,
      ]}
    />
  );
}

/** Bursts from its own centre each time `fireKey` changes (0 = idle). */
export function Confetti({ fireKey, count = 48 }: { fireKey: number; count?: number }) {
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: '50%', top: '40%', width: 0, height: 0, zIndex: 50 }}>
      {fireKey > 0 && Array.from({ length: count }, (_, i) => <Piece key={i} i={i} fireKey={fireKey} />)}
    </View>
  );
}

/** Gentle up-and-down float, for mascots and big emoji. */
export function Floaty({ children, amount = 8, duration = 1600, tilt = 0 }: {
  children: React.ReactNode;
  amount?: number;
  duration?: number;
  tilt?: number;
}) {
  const t = useSharedValue(0);
  useEffect(() => {
    t.value = withRepeat(withTiming(1, { duration, easing: Easing.inOut(Easing.sin) }), -1, true);
    return () => cancelAnimation(t);
  }, [t, duration]);
  const style = useAnimatedStyle(() => ({
    transform: [{ translateY: (t.value - 0.5) * amount * 2 }, { rotate: `${(t.value - 0.5) * tilt * 2}deg` }],
  }));
  return <Animated.View style={style}>{children}</Animated.View>;
}

/** Quick excited wiggle, repeated, used on the sealed gift box. */
export function Wiggle({ children, active = true }: { children: React.ReactNode; active?: boolean }) {
  const r = useSharedValue(0);
  useEffect(() => {
    if (!active) {
      cancelAnimation(r);
      r.value = withTiming(0, { duration: 150 });
      return;
    }
    r.value = withRepeat(
      withSequence(
        withDelay(900, withTiming(1, { duration: 90 })),
        withTiming(-1, { duration: 140 }),
        withTiming(1, { duration: 140 }),
        withTiming(-1, { duration: 140 }),
        withTiming(0, { duration: 90 }),
      ),
      -1,
    );
    return () => cancelAnimation(r);
  }, [active, r]);
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${r.value * 7}deg` }, { scale: 1 + Math.abs(r.value) * 0.04 }] }));
  return <Animated.View style={style}>{children}</Animated.View>;
}
