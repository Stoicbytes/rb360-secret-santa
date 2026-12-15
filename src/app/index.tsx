import { Redirect, router } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Character } from '@/components/Character';
import { Floaty } from '@/components/Effects';
import { Btn, Card, Confirm, Field, Screen, T, Toast, useToast } from '@/components/ui';
import { useStore } from '@/data/store';
import { C } from '@/theme';

export default function Login() {
  const { me, members, signInWithCredentials, signIn } = useStore();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [forgot, setForgot] = useState(false);
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  if (me) return <Redirect href="/home" />;

  const submit = () => {
    setBusy(true);
    setError(null);
    setTimeout(() => {
      const r = signInWithCredentials(email, password);
      setBusy(false);
      if (!r.ok) setError(r.error);
      else router.replace('/home');
    }, 450);
  };

  return (
    <Screen nav={false}>
      <Toast message={toast.msg} />
      <View style={{ alignItems: 'center', paddingTop: 18, gap: 4 }}>
        <Floaty amount={10} tilt={4} duration={1800}>
          <T size={92}>🎅</T>
        </Floaty>
        <T font="display" size={44} color={C.gold} center style={{ textShadowColor: C.ink, textShadowOffset: { width: 0, height: 4 }, textShadowRadius: 0 }}>
          RB360
        </T>
        <T font="display" size={32} color={C.cream} center style={{ marginTop: -4 }}>
          Secret Santa
        </T>
        <T font="bold" size={16} color={C.mint} center style={{ marginTop: 6 }}>
          Shhh… who has YOU? 🤫
        </T>
      </View>

      <Card delay={150}>
        <T font="display" size={24}>
          Hop in, elf!
        </T>
        <Field
          label="Email"
          value={email}
          onChangeText={setEmail}
          placeholder="you@company.com"
          autoCapitalize="none"
          keyboardType="email-address"
          autoComplete="email"
        />
        <Field
          label="Password"
          value={password}
          onChangeText={setPassword}
          placeholder="••••••••"
          secureTextEntry
          autoComplete="current-password"
          onSubmitEditing={submit}
          error={error}
        />
        <Btn label={busy ? 'Checking the list…' : "Let's go! 🎁"} onPress={submit} disabled={busy} />
        <Pressable onPress={() => setForgot(true)} accessibilityRole="link" style={{ alignSelf: 'center', padding: 6 }}>
          <T font="bold" size={15} color={C.redDark} style={{ textDecorationLine: 'underline' }}>
            Forgot your password?
          </T>
        </Pressable>
        <T size={13} color={C.greyText} center>
          Accounts are by invitation only. Ask Deva for your join link.
        </T>
      </Card>

      <Card tone="gold" delay={300}>
        <T font="display" size={20}>
          🧪 Preview mode
        </T>
        <T size={14} color="#5a4a10">
          Real logins arrive with the backend. For now, tap a teammate to explore the app as them. (Typing a first name like "tharun" with any 4+ character password also works.)
        </T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'center', marginTop: 4 }}>
          {members.map((m) => (
            <Pressable
              key={m.id}
              accessibilityLabel={`Preview as ${m.name}`}
              onPress={() => {
                signIn(m.id);
                router.replace('/home');
              }}
              style={({ pressed }) => ({ alignItems: 'center', width: 78, transform: [{ scale: pressed ? 0.92 : 1 }] })}
            >
              <Character index={m.character} size={58} />
              <T font="bold" size={12} center numberOfLines={1}>
                {m.name}
              </T>
              {m.role === 'admin' ? (
                <T font="bold" size={10} color={C.redDark}>
                  ADMIN
                </T>
              ) : null}
            </Pressable>
          ))}
        </View>
      </Card>

      <Confirm
        visible={forgot}
        title="Reset link on its way? 📬"
        body={
          email.trim()
            ? `We'll email a reset link to ${email.trim()} (backend coming soon, nothing is sent in preview).`
            : 'Type your email above first, then tap this again.'
        }
        yes="Send the link"
        yesVariant="gold"
        onYes={() => {
          setForgot(false);
          if (email.trim()) toast.show('Preview only: no email sent 📬');
        }}
        onClose={() => setForgot(false)}
      />
    </Screen>
  );
}
