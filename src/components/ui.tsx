import React, { useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleProp,
  Text,
  TextInput,
  TextInputProps,
  TextStyle,
  View,
  ViewStyle,
} from 'react-native';
import Animated, { FadeIn, FadeInDown, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C, F, W, hardShadow } from '@/theme';
import { Snow } from './Effects';

export function T({
  children,
  size = 16,
  color = C.ink,
  font = 'body',
  center,
  style,
  numberOfLines,
}: {
  children: React.ReactNode;
  size?: number;
  color?: string;
  font?: 'body' | 'bold' | 'display';
  center?: boolean;
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
}) {
  return (
    <Text
      numberOfLines={numberOfLines}
      style={[{ fontFamily: F[font], fontWeight: W[font], fontSize: size, color, textAlign: center ? 'center' : undefined, lineHeight: size * 1.25 }, style]}
    >
      {children}
    </Text>
  );
}

export function Screen({ children, nav = true }: { children: React.ReactNode; nav?: boolean }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: C.forest }}>
      <View pointerEvents="none" style={{ position: 'absolute', top: -120, right: -100, width: 320, height: 320, borderRadius: 320, backgroundColor: C.forestLight, opacity: 0.55 }} />
      <View pointerEvents="none" style={{ position: 'absolute', bottom: 80, left: -140, width: 300, height: 300, borderRadius: 300, backgroundColor: C.forestDark, opacity: 0.6 }} />
      <Snow />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ alignItems: 'center', paddingTop: insets.top + 8, paddingBottom: nav ? 132 + insets.bottom : 40 }}
      >
        <View style={{ width: '100%', maxWidth: 640, paddingHorizontal: 16, gap: 16 }}>{children}</View>
      </ScrollView>
    </View>
  );
}

export function Card({
  children,
  style,
  tone = 'cream',
  delay = 0,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  tone?: 'cream' | 'gold' | 'red' | 'mint' | 'sky' | 'dark';
  delay?: number;
}) {
  const bg = { cream: C.cream, gold: '#ffe08a', red: '#ffb0b0', mint: '#bdf2d2', sky: '#cdeaff', dark: C.forestDark }[tone];
  return (
    <Animated.View
      entering={FadeInDown.delay(delay).springify().damping(14)}
      style={[
        { backgroundColor: bg, borderRadius: 24, borderWidth: 3, borderColor: C.ink, padding: 16, gap: 10 },
        hardShadow(6, 'rgba(0,0,0,0.4)'),
        style,
      ]}
    >
      {children}
    </Animated.View>
  );
}

const BTN = {
  red: { bg: C.red, fg: '#fff', shadow: C.redDark },
  gold: { bg: C.gold, fg: C.ink, shadow: C.goldDark },
  green: { bg: C.mint, fg: C.ink, shadow: C.mintDark },
  white: { bg: '#fff', fg: C.ink, shadow: C.grey },
  dark: { bg: C.forestLight, fg: '#fff', shadow: C.forestDark },
};

export function Btn({
  label,
  onPress,
  variant = 'red',
  disabled,
  small,
  style,
}: {
  label: string;
  onPress?: () => void;
  variant?: keyof typeof BTN;
  disabled?: boolean;
  small?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const v = BTN[variant];
  return (
    <Pressable
      accessibilityRole="button"
      onPress={disabled ? undefined : onPress}
      style={({ pressed }) => [
        {
          backgroundColor: disabled ? C.grey : v.bg,
          borderRadius: 18,
          borderWidth: 3,
          borderColor: C.ink,
          paddingVertical: small ? 8 : 14,
          paddingHorizontal: small ? 14 : 22,
          alignItems: 'center',
          justifyContent: 'center',
          opacity: disabled ? 0.7 : 1,
          transform: [{ translateY: pressed && !disabled ? 4 : 0 }, { scale: pressed && !disabled ? 0.98 : 1 }],
        },
        hardShadow(pressed && !disabled ? 1 : 5, disabled ? '#a39e8a' : C.ink),
        style,
      ]}
    >
      <T font="display" size={small ? 15 : 20} color={disabled ? C.greyText : v.fg}>
        {label}
      </T>
    </Pressable>
  );
}

export function Pill({ label, tone }: { label: string; tone: 'green' | 'grey' | 'gold' | 'red' | 'sky' }) {
  const bg = { green: C.mint, grey: '#e4e0d0', gold: C.gold, red: '#ffb0b0', sky: C.sky }[tone];
  return (
    <View style={{ backgroundColor: bg, borderRadius: 99, borderWidth: 2.5, borderColor: C.ink, paddingHorizontal: 10, paddingVertical: 3, alignSelf: 'flex-start' }}>
      <T font="bold" size={13}>
        {label}
      </T>
    </View>
  );
}

export function ProgressBar({ value, max, color = C.mint }: { value: number; max: number; color?: string }) {
  const pct = max === 0 ? 0 : Math.min(100, (value / max) * 100);
  return (
    <View style={{ height: 22, borderRadius: 14, borderWidth: 3, borderColor: C.ink, backgroundColor: '#fff', overflow: 'hidden' }}>
      <View style={{ width: `${pct}%`, height: '100%', backgroundColor: color, borderRightWidth: pct > 0 && pct < 100 ? 3 : 0, borderColor: C.ink }} />
    </View>
  );
}

export function Field({ label, error, ...props }: TextInputProps & { label: string; error?: string | null }) {
  const [focus, setFocus] = useState(false);
  return (
    <View style={{ gap: 4 }}>
      <T font="bold" size={14}>
        {label}
      </T>
      <TextInput
        placeholderTextColor="#a8a28b"
        {...props}
        onFocus={(e) => {
          setFocus(true);
          props.onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocus(false);
          props.onBlur?.(e);
        }}
        style={[
          {
            backgroundColor: '#fff',
            borderWidth: 3,
            borderColor: error ? C.red : focus ? C.goldDark : C.ink,
            borderRadius: 16,
            paddingHorizontal: 14,
            paddingVertical: 11,
            fontFamily: F.body,
            fontWeight: W.body,
            fontSize: 17,
            color: C.ink,
            ...(Platform.OS === 'web' ? ({ outlineStyle: 'none', outlineWidth: 0 } as unknown as TextStyle) : null),
          },
          props.multiline ? { minHeight: 76, textAlignVertical: 'top' } : null,
        ]}
      />
      {error ? (
        <T font="bold" size={13} color={C.redDark}>
          {error}
        </T>
      ) : null}
    </View>
  );
}

/** Centered pop-up used for forms and confirmations. */
export function Sheet({ visible, onClose, children }: { visible: boolean; onClose: () => void; children: React.ReactNode }) {
  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose}>
      <Animated.View entering={FadeIn.duration(150)} style={{ flex: 1, backgroundColor: 'rgba(5,20,12,0.7)' }}>
        <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityLabel="Close" />
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          pointerEvents="box-none"
          style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, justifyContent: 'center', alignItems: 'center', padding: 16 }}
        >
          <Animated.View
            entering={ZoomIn.springify().damping(13)}
            style={[
              { width: '100%', maxWidth: 460, maxHeight: '92%', backgroundColor: C.cream, borderRadius: 26, borderWidth: 3, borderColor: C.ink, overflow: 'hidden' },
              hardShadow(7, 'rgba(0,0,0,0.5)'),
            ]}
          >
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 18, gap: 12 }}>
              {children}
            </ScrollView>
          </Animated.View>
        </KeyboardAvoidingView>
      </Animated.View>
    </Modal>
  );
}

export function Confirm({
  visible,
  title,
  body,
  yes,
  yesVariant = 'red',
  onYes,
  onClose,
}: {
  visible: boolean;
  title: string;
  body: string;
  yes: string;
  yesVariant?: keyof typeof BTN;
  onYes: () => void;
  onClose: () => void;
}) {
  return (
    <Sheet visible={visible} onClose={onClose}>
      <T font="display" size={26} center>
        {title}
      </T>
      <T size={17} center color="#3d5446">
        {body}
      </T>
      <View style={{ gap: 10, marginTop: 4 }}>
        <Btn label={yes} variant={yesVariant} onPress={onYes} />
        <Btn label="Not yet" variant="white" onPress={onClose} />
      </View>
    </Sheet>
  );
}

export function Toast({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <Animated.View
      entering={FadeInDown.springify()}
      style={[
        { position: 'absolute', top: 14, alignSelf: 'center', zIndex: 99, backgroundColor: C.gold, borderWidth: 3, borderColor: C.ink, borderRadius: 18, paddingHorizontal: 16, paddingVertical: 10, maxWidth: '90%' },
        hardShadow(4),
      ]}
    >
      <T font="bold" size={15} center>
        {message}
      </T>
    </Animated.View>
  );
}

export function useToast() {
  const [msg, setMsg] = useState<string | null>(null);
  const show = React.useCallback((m: string) => {
    setMsg(m);
    setTimeout(() => setMsg((cur) => (cur === m ? null : cur)), 2600);
  }, []);
  return { msg, show };
}
